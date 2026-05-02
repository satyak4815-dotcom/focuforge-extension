const WebSocket = require('ws');

const wss = new WebSocket.Server({ port: 8080 });

// State to track rooms and users
// rooms: { "ABCD": { users: { "userId": { name, status, xp, ws } } } }
const rooms = {};

wss.on('connection', (ws) => {
  let currentUser = { id: null, roomId: null };

  ws.on('message', (messageAsString) => {
    try {
      const data = JSON.parse(messageAsString);
      const action = data.action;

      if (action === 'host') {
        const roomId = Math.random().toString(36).substring(2, 7).toUpperCase();
        const userId = Math.random().toString(36).substring(2, 10);
        
        rooms[roomId] = {
          users: {
            [userId]: {
              name: data.name,
              status: 'idle',
              xp: data.xp || 0,
              ws: ws
            }
          }
        };

        currentUser = { id: userId, roomId: roomId };
        
        ws.send(JSON.stringify({ type: 'hosted', roomId, userId }));
        broadcastRoomState(roomId);
      } 
      else if (action === 'join') {
        const roomId = data.roomId.toUpperCase();
        if (!rooms[roomId]) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
          return;
        }

        const userId = Math.random().toString(36).substring(2, 10);
        rooms[roomId].users[userId] = {
          name: data.name,
          status: 'idle',
          xp: data.xp || 0,
          ws: ws
        };

        currentUser = { id: userId, roomId: roomId };
        
        ws.send(JSON.stringify({ type: 'joined', roomId, userId }));
        broadcastRoomState(roomId);
      }
      else if (action === 'update_state') {
        if (!currentUser.roomId || !rooms[currentUser.roomId]) return;
        
        const userRecord = rooms[currentUser.roomId].users[currentUser.id];
        if (userRecord) {
          if (data.status !== undefined) userRecord.status = data.status;
          if (data.xp !== undefined) userRecord.xp = data.xp;
          broadcastRoomState(currentUser.roomId);
        }
      }
      else if (action === 'leave') {
         if (currentUser.roomId && rooms[currentUser.roomId]) {
           delete rooms[currentUser.roomId].users[currentUser.id];
           broadcastRoomState(currentUser.roomId);
           
           if (Object.keys(rooms[currentUser.roomId].users).length === 0) {
             delete rooms[currentUser.roomId];
           }
         }
         currentUser = { id: null, roomId: null };
      }

    } catch (e) {
      console.error("Error processing message", e);
    }
  });

  ws.on('close', () => {
    if (currentUser.roomId && rooms[currentUser.roomId]) {
      delete rooms[currentUser.roomId].users[currentUser.id];
      broadcastRoomState(currentUser.roomId);
      
      if (Object.keys(rooms[currentUser.roomId].users).length === 0) {
        delete rooms[currentUser.roomId];
      }
    }
  });
});

function broadcastRoomState(roomId) {
  if (!rooms[roomId]) return;
  
  const room = rooms[roomId];
  const publicUsers = Object.keys(room.users).map(userId => {
    return {
      id: userId,
      name: room.users[userId].name,
      status: room.users[userId].status,
      xp: room.users[userId].xp
    };
  });

  const statePayload = JSON.stringify({
    type: 'room_state',
    users: publicUsers
  });

  Object.values(room.users).forEach(user => {
    if (user.ws.readyState === WebSocket.OPEN) {
      user.ws.send(statePayload);
    }
  });
}

console.log("Squad Sync Server running on ws://localhost:8080");
