const mongoose = require('mongoose');
const Note = require('../models/Note');
const appEvents = require('../events/appEvents');

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

function canAccessNote(note, user) {
  return note.owner.toString() === user.id || user.role === 'admin';
}

/**
 * Create a new note owned by the authenticated user.
 */
async function createNote(req, res) {
  try {
    const { title, content } = req.body;
    if (!title || !content) {
      return res.status(400).json({ message: 'Title and content are required' });
    }

    const note = await Note.create({
      title,
      content,
      owner: req.user.id,
    });

    appEvents.emit('note:created', {
      noteId: note._id.toString(),
      owner: req.user.id,
      title: note.title,
    });

    return res.status(201).json(note);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: 'Server error creating note' });
  }
}

/**
 * Get notes for the authenticated user (admins can view all notes).
 */
async function getNotes(req, res) {
  try {
    const filter = req.user.role === 'admin' ? {} : { owner: req.user.id };
    const notes = await Note.find(filter).sort({ createdAt: 1 });
    return res.status(200).json(notes);
  } catch (error) {
    return res.status(500).json({ message: 'Server error fetching notes' });
  }
}

/**
 * Get a single note by ID if owned by the user or if user is admin.
 */
async function getNoteById(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid note ID' });
    }

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    if (!canAccessNote(note, req.user)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    return res.status(200).json(note);
  } catch (error) {
    return res.status(500).json({ message: 'Server error fetching note' });
  }
}

/**
 * Update a note by ID if owned by the user or if user is admin.
 */
async function updateNote(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid note ID' });
    }

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    if (!canAccessNote(note, req.user)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const { title, content } = req.body;
    if (title !== undefined) note.title = title;
    if (content !== undefined) note.content = content;

    const updatedNote = await note.save();

    appEvents.emit('note:updated', {
      noteId: updatedNote._id.toString(),
      updatedBy: req.user.id,
    });

    return res.status(200).json(updatedNote);
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: 'Server error updating note' });
  }
}

/**
 * Delete a note by ID if owned by the user or if user is admin.
 */
async function deleteNote(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid note ID' });
    }

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ message: 'Note not found' });
    }

    if (!canAccessNote(note, req.user)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    await note.deleteOne();

    appEvents.emit('note:deleted', {
      noteId: id,
      deletedBy: req.user.id,
    });

    return res.status(200).json({ message: 'Note deleted' });
  } catch (error) {
    return res.status(500).json({ message: 'Server error deleting note' });
  }
}

module.exports = {
  createNote,
  getNotes,
  getNoteById,
  updateNote,
  deleteNote,
};
