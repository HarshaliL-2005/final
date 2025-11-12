// server.js
const express = require('express');
const app = express();
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

app.use(cors());
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false })); // parse form data
app.use(express.json());

app.get('/', (req, res) => {
  res.sendFile(__dirname + '/views/index.html');
});

// --- MongoDB connection ---
const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  console.error('Error: set MONGO_URI in .env');
  process.exit(1);
}
mongoose.connect(mongoUri, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

// --- Schemas ---
const { Schema } = mongoose;

const userSchema = new Schema({
  username: { type: String, required: true, unique: true },
});

const exerciseSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  description: { type: String, required: true },
  duration: { type: Number, required: true },
  date: { type: Date, required: true },
});

const User = mongoose.model('User', userSchema);
const Exercise = mongoose.model('Exercise', exerciseSchema);

// --- Routes ---

// Create new user
app.post('/api/users', async (req, res) => {
  try {
    const username = req.body.username;
    if (!username) return res.status(400).json({ error: 'username required' });

    // Create user (if username unique constraint fails, return existing)
    let user = await User.findOne({ username });
    if (!user) {
      user = new User({ username });
      await user.save();
    }

    res.json({ username: user.username, _id: user._id.toString() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Get all users
app.get('/api/users', async (req, res) => {
  try {
    const users = await User.find({}, 'username _id').exec();
    const out = users.map(u => ({ username: u.username, _id: u._id.toString() }));
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Add exercise
app.post('/api/users/:_id/exercises', async (req, res) => {
  try {
    const userId = req.params._id;
    const { description, duration, date } = req.body;

    if (!description || !duration) {
      return res.status(400).json({ error: 'description and duration required' });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(400).json({ error: 'unknown userId' });

    // parse duration to number
    const durationNum = Number(duration);
    if (Number.isNaN(durationNum)) return res.status(400).json({ error: 'duration must be a number' });

    // parse date (optional)
    let dateObj;
    if (!date) {
      dateObj = new Date();
    } else {
      dateObj = new Date(date);
      if (dateObj.toString() === 'Invalid Date') {
        return res.status(400).json({ error: 'Invalid date' });
      }
    }

    const exercise = new Exercise({
      userId: user._id,
      description,
      duration: durationNum,
      date: dateObj,
    });

    await exercise.save();

    // Response should be user object with exercise fields added
    res.json({
      _id: user._id.toString(),
      username: user.username,
      date: dateObj.toDateString(),
      duration: durationNum,
      description: description,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// Get logs
app.get('/api/users/:_id/logs', async (req, res) => {
  try {
    const userId = req.params._id;
    const { from, to, limit } = req.query;

    const user = await User.findById(userId);
    if (!user) return res.status(400).json({ error: 'unknown userId' });

    const filter = { userId: user._id };

    if (from) {
      const fromDate = new Date(from);
      if (fromDate.toString() === 'Invalid Date') return res.status(400).json({ error: 'Invalid from date' });
      filter.date = { ...(filter.date || {}), $gte: fromDate };
    }
    if (to) {
      const toDate = new Date(to);
      if (toDate.toString() === 'Invalid Date') return res.status(400).json({ error: 'Invalid to date' });
      filter.date = { ...(filter.date || {}), $lte: toDate };
    }

    let query = Exercise.find(filter).select('description duration date -_id').sort({ date: 'asc' });

    if (limit) {
      const lim = Number(limit);
      if (Number.isNaN(lim)) return res.status(400).json({ error: 'limit must be a number' });
      query = query.limit(lim);
    }

    const exercises = await query.exec();

    const log = exercises.map(e => ({
      description: e.description,
      duration: e.duration,
      date: e.date.toDateString(),
    }));

    res.json({
      _id: user._id.toString(),
      username: user.username,
      count: log.length,
      log: log,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'server error' });
  }
});

// --- Start server ---
const listener = app.listen(process.env.PORT || 3000, () => {
  console.log('Your app is listening on port ' + listener.address().port);
});
