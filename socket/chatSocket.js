const jwt = require('jsonwebtoken');
const appEvents = require('../events/appEvents');

/**
 * Initialize Socket.IO real-time chat handlers with optional JWT handshake verification.
 */
function initChatSocket(io) {
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      return next();
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = decoded;
      return next();
    } catch (error) {
      return next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    socket.on('joinRoom', (payload) => {
      const room = typeof payload === 'string' ? payload : (payload && payload.room) || 'general';
      socket.join(room);
      console.log(`${socket.id} joined room ${room}`);

      socket.to(room).emit('userJoined', {
        socketId: socket.id,
        room,
        username: socket.user ? socket.user.username : socket.id,
      });
    });

    socket.on('chatMessage', (payload) => {
      const room = (payload && payload.room) || 'general';
      const sender =
        (payload && payload.username) ||
        (socket.user && socket.user.username) ||
        socket.id;
      const message = typeof payload === 'string' ? payload : payload && payload.message;

      if (!message) return;

      console.log(`[${room}] ${sender}: ${message}`);
      io.to(room).emit('chatMessage', {
        room,
        username: sender,
        message,
        timestamp: new Date().toISOString(),
      });

      appEvents.emit('chat:message', { room, username: sender });
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
    });
  });
}

module.exports = initChatSocket;
