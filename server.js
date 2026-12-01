const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const USERS_FILE = path.join(__dirname, 'users.json');

// Wczytanie użytkowników z pliku lub utworzenie domyślnych
function loadUsers() {
    if (!fs.existsSync(USERS_FILE)) {
        const initial = {
            ziomek1: { password: 'haslo123', avatar: '' },
            ziomek2: { password: 'tajne456', avatar: '' }
        };
        fs.writeFileSync(USERS_FILE, JSON.stringify(initial, null, 2));
        return initial;
    }
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
}

function saveUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function isValidAvatar(avatar) {
    if (!avatar || typeof avatar !== 'string') return '';
    // Pozwalamy na http(s) lub obrazek base64 (do ok. 400 KB)
    if (/^https?:\/\//i.test(avatar) && avatar.length < 1000) return avatar;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(avatar) && avatar.length < 550000) {
        return avatar;
    }
    return '';
}

app.use(express.json({ limit: '1mb' }));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Rejestracja nowego użytkownika
app.post('/api/register', (req, res) => {
    const { username, password, avatar } = req.body;
    const cleanUser = typeof username === 'string' ? username.trim() : '';

    if (!cleanUser || cleanUser.length < 2 || cleanUser.length > 20) {
        return res.status(400).json({ ok: false, error: 'Login musi mieć od 2 do 20 znaków' });
    }
    if (!password || typeof password !== 'string' || password.length < 4) {
        return res.status(400).json({ ok: false, error: 'Hasło musi mieć min. 4 znaki' });
    }

    const users = loadUsers();
    if (users[cleanUser]) {
        return res.status(409).json({ ok: false, error: 'Taki login już istnieje' });
    }

    const safeAvatar = isValidAvatar(avatar);
    users[cleanUser] = { password, avatar: safeAvatar };
    saveUsers(users);

    return res.json({ ok: true, user: cleanUser, avatar: safeAvatar });
});

// Logowanie istniejącego użytkownika
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const cleanUser = typeof username === 'string' ? username.trim() : '';
    const users = loadUsers();

    if (cleanUser && users[cleanUser] && users[cleanUser].password === password) {
        return res.json({
            ok: true,
            user: cleanUser,
            avatar: users[cleanUser].avatar || ''
        });
    }

    return res.status(401).json({ ok: false, error: 'Nieprawidłowy login lub hasło' });
});

// Autoryzacja połączenia WebSocket
io.use((socket, next) => {
    const { username, password } = socket.handshake.auth || {};
    const cleanUser = typeof username === 'string' ? username.trim() : '';
    const users = loadUsers();

    if (cleanUser && users[cleanUser] && users[cleanUser].password === password) {
        socket.user = cleanUser;
        socket.avatar = users[cleanUser].avatar || '';
        return next();
    }

    next(new Error('Brak autoryzacji'));
});

io.on('connection', (socket) => {
    console.log(`Połączono: ${socket.user}`);

    socket.on('chat message', (text) => {
        if (typeof text !== 'string' || !text.trim()) return;

        // Odświeżamy avatar na wypadek zmiany w pliku users.json
        const users = loadUsers();
        const avatar = users[socket.user]?.avatar || socket.avatar || '';

        io.emit('chat message', {
            user: socket.user,
            avatar,
            text: text.trim()
        });
    });

    socket.on('disconnect', () => {
        console.log(`Rozłączono: ${socket.user}`);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Czat działa na porcie ${PORT}`);
});