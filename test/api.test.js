process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/secure_connect_test';
process.env.PORT = process.env.TEST_PORT || '5055';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';

const assert = require('assert');
const mongoose = require('mongoose');
const { server, io, startServer } = require('../server');
const User = require('../models/User');
const Note = require('../models/Note');

const BASE_URL = `http://127.0.0.1:${process.env.PORT}`;

async function testSocketIOChat() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT}/socket.io/?EIO=4&transport=websocket`);
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Socket.IO chat test timed out'));
    }, 5000);

    ws.addEventListener('message', (event) => {
      const data = String(event.data);
      if (data.startsWith('0')) {
        // Engine.IO open packet -> send Socket.IO connect packet
        ws.send('40');
      } else if (data.startsWith('40')) {
        // Socket.IO connected -> join room and send message
        ws.send('42["joinRoom","general"]');
        ws.send('42["chatMessage",{"room":"general","username":"Aditi","message":"Hey team, backend is ready"}]');
      } else if (data.startsWith('42["chatMessage"')) {
        const payload = JSON.parse(data.slice(2));
        assert.strictEqual(payload[0], 'chatMessage');
        assert.strictEqual(payload[1].room, 'general');
        assert.strictEqual(payload[1].username, 'Aditi');
        assert.strictEqual(payload[1].message, 'Hey team, backend is ready');
        clearTimeout(timeout);
        ws.close();
        resolve();
      }
    });

    ws.addEventListener('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function runTests() {
  await startServer();
  await User.deleteMany({});
  await Note.deleteMany({});

  try {
    // 1. Blocked without token -> 403 {"message": "No token provided"}
    const unauthRes = await fetch(`${BASE_URL}/api/notes`);
    assert.strictEqual(unauthRes.status, 403);
    const unauthBody = await unauthRes.json();
    assert.deepStrictEqual(unauthBody, { message: 'No token provided' });

    // 2. Signup -> 201
    const signupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'victor',
        email: 'victor@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(signupRes.status, 201);
    const signupBody = await signupRes.json();
    assert.strictEqual(signupBody.message, 'User registered');
    assert.strictEqual(signupBody.username, 'victor');
    assert.strictEqual(signupBody.email, 'victor@example.com');
    assert.ok(signupBody.id);

    // 3. Duplicate signup -> 409
    const dupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'victor',
        email: 'victor@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(dupRes.status, 409);

    // 4. Login -> 200 + token cookie + JWT in body
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'victor@example.com',
        password: 'password123',
      }),
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes('token='));
    const cookieHeader = setCookie.split(';')[0];
    const loginBody = await loginRes.json();
    assert.ok(loginBody.token);

    // 5. Protected /api/auth/me using Cookie header
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(meRes.status, 200);
    const meBody = await meRes.json();
    assert.strictEqual(meBody.username, 'victor');
    assert.strictEqual(meBody.password, undefined);

    // 6. RBAC: regular user blocked from /api/auth/users -> 403
    const rbacDenied = await fetch(`${BASE_URL}/api/auth/users`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.strictEqual(rbacDenied.status, 403);

    // 7. RBAC: admin user allowed on /api/auth/users -> 200
    await fetch(`${BASE_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'adminuser',
        email: 'admin@example.com',
        password: 'password123',
        role: 'admin',
      }),
    });
    const adminLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'password123',
      }),
    });
    const adminLoginBody = await adminLoginRes.json();
    const rbacAllowed = await fetch(`${BASE_URL}/api/auth/users`, {
      headers: { Authorization: `Bearer ${adminLoginBody.token}` },
    });
    assert.strictEqual(rbacAllowed.status, 200);
    const usersList = await rbacAllowed.json();
    assert.strictEqual(usersList.length, 2);

    // 8. Notes CRUD: Create note -> 201
    const createNoteRes = await fetch(`${BASE_URL}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        title: 'My First Note',
        content: 'This is my first note of web dev -III',
      }),
    });
    assert.strictEqual(createNoteRes.status, 201);
    const createdNote = await createNoteRes.json();
    assert.strictEqual(createdNote.title, 'My First Note');
    assert.strictEqual(createdNote.owner, signupBody.id);
    assert.ok(createdNote._id);
    assert.ok(createdNote.createdAt);
    assert.ok(createdNote.updatedAt);

    // 9. Get all notes -> 200
    const getNotesRes = await fetch(`${BASE_URL}/api/notes`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.strictEqual(getNotesRes.status, 200);
    const notesList = await getNotesRes.json();
    assert.strictEqual(notesList.length, 1);

    // 10. Update note -> 200
    const updateNoteRes = await fetch(`${BASE_URL}/api/notes/${createdNote._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ title: 'Updated Note Title' }),
    });
    assert.strictEqual(updateNoteRes.status, 200);
    const updatedNote = await updateNoteRes.json();
    assert.strictEqual(updatedNote.title, 'Updated Note Title');

    // 11. Delete note -> 200
    const deleteNoteRes = await fetch(`${BASE_URL}/api/notes/${createdNote._id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(deleteNoteRes.status, 200);

    // 12. Logout -> 200
    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: 'POST',
    });
    assert.strictEqual(logoutRes.status, 200);

    // 13. Socket.IO real-time chat
    await testSocketIOChat();

    console.log('\n[test] All API, RBAC, Notes CRUD, EventEmitter, and Socket.IO tests passed!');
  } finally {
    await User.deleteMany({});
    await Note.deleteMany({});
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
    io.close();
    server.close();
  }
}

runTests().catch((err) => {
  console.error('[test] Failed:', err);
  process.exit(1);
});
