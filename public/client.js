const loginModal = document.getElementById('login-modal');
const usernameForm = document.getElementById('username-form');
const usernameInput = document.getElementById('username-input');
const modalError = document.getElementById('modal-error');
const displayUsername = document.getElementById('display-username');
const roomTitle = document.getElementById('roomTitle');
const channelList = document.getElementById('channelList');
const form = document.getElementById('form');
const input = document.getElementById('input');
const messages = document.getElementById('messages');
const errorLine = document.getElementById('error_line');

const defaultTitle = 'Ping Me';
const defaultFavicon = '/chat.png';
const bellFavicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://w3.org" viewBox="0 0 100 100"><text y=".9em" font-size="90">🔔</text></svg>')}`;

// Custom Channel Names
const channels = [
    { id: 1, name: 'general' },
    { id: 2, name: 'random' },
    { id: 3, name: 'announcements' },
    { id: 4, name: 'help' },
    { id: 5, name: 'coding' },
    { id: 6, name: 'gaming' },
    { id: 7, name: 'music' },
    { id: 8, name: 'memes' },
    { id: 9, name: 'projects' },
    { id: 10, name: 'off-topic' }
];

const unreadCounts = {};
let tabUnreadCount = 0;
let currentChannel = 1;
let username = localStorage.getItem('chat_username');

function getChannelName(id) {
    const found = channels.find(c => c.id === id);
    return found ? found.name : `channel-${id}`;
}

// Build clickable sidebar channels with hidden unread badges
channels.forEach((ch) => {
    const li = document.createElement('li');
    li.className = 'channel-item' + (ch.id === 1 ? ' active' : '');
    li.dataset.channel = ch.id;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = `# ${ch.name}`;

    const badge = document.createElement('span');
    badge.className = 'unread-badge hidden';
    badge.id = `badge-${ch.id}`;
    badge.textContent = '0';

    li.appendChild(nameSpan);
    li.appendChild(badge);
    channelList.appendChild(li);
});

function setChannelUnread(channelId, count) {
    unreadCounts[channelId] = count;
    const badge = document.getElementById(`badge-${channelId}`);
    const item = document.querySelector(`.channel-item[data-channel="${channelId}"]`);
    if (!badge || !item) return;

    if (count > 0) {
        badge.textContent = count;
        badge.classList.remove('hidden');
        item.classList.add('has-unread');
    } else {
        badge.textContent = '0';
        badge.classList.add('hidden');
        item.classList.remove('has-unread');
    }
}

function getFormattedTime() {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function updateFavicon(isNotification) {
    const oldLink = document.getElementById('favicon');
    const newLink = document.createElement('link');
    newLink.id = 'favicon';
    newLink.rel = 'icon';
    newLink.type = isNotification ? 'image/svg+xml' : 'image/png';
    newLink.href = isNotification ? bellFavicon : defaultFavicon;
    if (oldLink) oldLink.remove();
    document.head.appendChild(newLink);
}

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        tabUnreadCount = 0;
        document.title = defaultTitle;
        updateFavicon(false);
    }
});

function renderMessage(data, currentUser) {
    const isSelf = data.username === currentUser;
    const item = document.createElement('li');
    item.className = `message ${isSelf ? 'self' : 'other'}`;

    const metaLine = document.createElement('div');
    metaLine.className = 'meta-line';

    if (!isSelf) {
        const sender = document.createElement('span');
        sender.className = 'sender';
        sender.textContent = data.username;
        metaLine.appendChild(sender);
    }

    const timeLabel = document.createElement('span');
    timeLabel.className = 'timestamp';
    timeLabel.textContent = data.timestamp || getFormattedTime();
    metaLine.appendChild(timeLabel);

    const bubble = document.createElement('div');
    bubble.className = 'bubble';

    if (data.text.endsWith('!')) {
        bubble.textContent = isSelf ? `You screamed ${data.text}` : `${data.username} screamed ${data.text}`;
    } else {
        bubble.textContent = data.text;
    }

    item.appendChild(metaLine);
    item.appendChild(bubble);
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
}

function initChat(user) {
    displayUsername.textContent = user;
    const socket = io({ auth: { username: user } });

    // Channel switching via sidebar clicks
    channelList.addEventListener('click', (e) => {
        const item = e.target.closest('.channel-item');
        if (!item) return;

        const newChannel = Number(item.dataset.channel);
        if (newChannel === currentChannel) return;

        const prevChannel = currentChannel;
        currentChannel = newChannel;

        roomTitle.textContent = `# ${getChannelName(currentChannel)}`;
        input.placeholder = `Send a message to #${getChannelName(currentChannel)}...`;

        document.querySelectorAll('.channel-item').forEach((el) => {
            el.classList.toggle('active', Number(el.dataset.channel) === currentChannel);
        });

        setChannelUnread(currentChannel, 0);
        messages.innerHTML = '';
        socket.emit('room_change', { prevroom: prevChannel, newroom: currentChannel });
    });

    // Load MongoDB history when joining or switching channels
    socket.on('channel history', (history) => {
        messages.innerHTML = '';
        history.forEach((msg) => renderMessage(msg, user));
    });

    socket.on('online count', (count) => {
        document.getElementById('online-count').textContent = `${count} online`;
    });


    // Send message (renders immediately on your side like iMessage)
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;

        if (text.length > 250) {
            errorLine.textContent = 'Your message is too long (max 250 characters)';
            setTimeout(() => { errorLine.textContent = ''; }, 4000);
            return;
        }

        const timestamp = getFormattedTime();
        renderMessage({ username: user, text, timestamp }, user);

        socket.emit('chat message', { room: currentChannel, text, timestamp });
        input.value = '';
    });

    // Receive messages from other users
    socket.on('chat message', (data) => {
        const msgRoom = Number(data.room) || 1;

        if (msgRoom !== currentChannel) {
            setChannelUnread(msgRoom, (unreadCounts[msgRoom] || 0) + 1);
        } else {
            renderMessage(data, user);
        }

        if (data.username !== user && document.hidden) {
            tabUnreadCount++;
            document.title = `(${tabUnreadCount}) #${getChannelName(msgRoom)} - ${data.username}`;
            updateFavicon(true);
        }
    });
}

if (!username || username.trim() === '' || username.trim().toLowerCase() === 'system') {
    loginModal.classList.remove('hidden');
    usernameInput.focus();

    usernameForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const chosen = usernameInput.value.trim();
        if (!chosen || chosen.toLowerCase() === 'system') return;

        try {
            const response = await fetch(`/check?username=${encodeURIComponent(chosen)}`);
            if (!response.ok) {
                modalError.textContent = 'That username is already taken. Try another!';
                return;
            }

            username = chosen;
            localStorage.setItem('chat_username', username);
            loginModal.classList.add('hidden');
            initChat(username);
            input.focus();
        } catch (err) {
            modalError.textContent = 'Could not connect to server.';
        }
    });
} else {
    initChat(username);
}
