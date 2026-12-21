require('dotenv').config();
const express = require('express');
const { createServer } = require('node:http');
const path = require('node:path');
const { Server } = require('socket.io');
const mongo = require('./config/mongoConfig.js');

const app = express();
const server = createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const activeUsers = new Set();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.render('home');
});

app.get('/check', async (req, res) => {
    const username = req.query.username?.trim();
    if (!username || username.toLowerCase() === 'system') {
        return res.sendStatus(400);
    }

    const lower = username.toLowerCase();
    for (const active of activeUsers) {
        if (active.toLowerCase() === lower) {
            return res.sendStatus(400);
        }
    }

    try {
        const db = mongo.getDb();
        const existingMsg = await db.collection('messages').findOne({
            username: { $regex: new RegExp(`^${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
        });
        if (existingMsg) {
            return res.sendStatus(400);
        }
        res.sendStatus(200);
    } catch (err) {
        console.error('Error checking username:', err);
        res.sendStatus(500);
    }
});

async function loadChannelHistory(socket, roomNumber) {
    try {
        const db = mongo.getDb();
        const query = roomNumber === 1
            ? { $or: [{ room: 1 }, { room: { $exists: false } }] }
            : { room: roomNumber };

        const messages = await db.collection('messages')
            .find(query, { projection: { _id: 0 } })
            .toArray();

        socket.emit('channel history', messages);
    } catch (err) {
        console.error(`Error loading messages for channel ${roomNumber}:`, err);
    }
}

mongo.connectToMongoDB()
    .then(() => {
        console.log('MongoDB ready - configuring application sockets...');

        io.use((socket, next) => {
            const username = socket.handshake.auth.username;
            if (!username || username.trim() === '' || username.trim().toLowerCase() === 'system') {
                return next(new Error('Auth failed. Username is required to connect'));
            }
            socket.username = username.trim();
            next();
        });

        io.on('connection', async (socket) => {
            io.emit('online count', activeUsers.size);
            activeUsers.add(socket.username);
            socket.currentRoom = 1;
            socket.join('channel-1');

            await loadChannelHistory(socket, 1);

            socket.on('room_change', async (data) => {
                const newRoom = Number(data.newroom);
                if (!Number.isInteger(newRoom) || newRoom < 1 || newRoom > 10) return;

                socket.leave(`channel-${socket.currentRoom}`);
                socket.currentRoom = newRoom;
                socket.join(`channel-${newRoom}`);

                await loadChannelHistory(socket, newRoom);
            });

            socket.on('chat message', async (data) => {
                const room = Number(data.room) || 1;
                const text = String(data.text || '').trim();
                const timestamp = data.timestamp || new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

                if (!text || text.length > 250) return;

                const msgDoc = {
                    room,
                    username: socket.username,
                    text,
                    timestamp
                };

                try {
                    const db = mongo.getDb();
                    await db.collection('messages').insertOne(msgDoc);
                } catch (e) {
                    console.error('Failed to save to db:', e);
                }

                socket.broadcast.emit('chat message', msgDoc);
            });

            socket.on('disconnect', () => {
                activeUsers.delete(socket.username);
                io.emit('online count', activeUsers.size);
                console.log(`User disconnected: ${socket.username}`);
            });
        });

        server.listen(PORT, () => {
            console.log(`App running on port:${PORT}`);
        });
    })
    .catch((err) => {
        console.error('Critical database initialization failure. App closing.', err);
        process.exit(1);
    });
