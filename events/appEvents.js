const EventEmitter = require('events');

class AppEmitter extends EventEmitter {}

const appEvents = new AppEmitter();

appEvents.on('user:registered', ({ id, username, email }) => {
  console.log(`[event] user:registered -> ${username} (${email}) [id=${id}]`);
});

appEvents.on('user:loggedIn', ({ id, username, role }) => {
  console.log(`[event] user:loggedIn -> ${username} (role=${role}) [id=${id}]`);
});

appEvents.on('note:created', ({ noteId, owner, title }) => {
  console.log(`[event] note:created -> "${title}" [id=${noteId}, owner=${owner}]`);
});

appEvents.on('note:updated', ({ noteId, updatedBy }) => {
  console.log(`[event] note:updated -> [id=${noteId}, by=${updatedBy}]`);
});

appEvents.on('note:deleted', ({ noteId, deletedBy }) => {
  console.log(`[event] note:deleted -> [id=${noteId}, by=${deletedBy}]`);
});

appEvents.on('chat:message', ({ room, username }) => {
  console.log(`[event] chat:message -> room=${room}, sender=${username}`);
});

module.exports = appEvents;
