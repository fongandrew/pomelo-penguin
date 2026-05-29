/**
 * Minimap module — wires the 🗺️ HUD button to a modal that shows the level's
 * super-map, with each visited room rendered as a cell. The current room is
 * highlighted; doors leading to OTHER visited rooms get a small stub on the
 * relevant edge so adjacent cells visually "connect" through the grid gap.
 */

/** @typedef {import('./world.js').State} State */
/** @typedef {import('./world.js').ParsedRoom} ParsedRoom */

/**
 * Wire the HUD map button. `getState` is a getter so the renderer always sees
 * the latest state when the modal opens (level transitions swap state.level).
 *
 * @param {() => State} getState
 * @returns {() => void} teardown
 */
export function installMinimap(getState) {
	const trigger = document.getElementById('hud-map');
	const overlay = document.getElementById('map-overlay');
	const container = document.getElementById('map-container');
	const title = document.getElementById('map-title');
	const closeBtn = document.getElementById('map-close');
	if (!trigger || !overlay || !container || !closeBtn) return () => {};

	const open = () => {
		const state = getState();
		if (title) title.textContent = state.level.name || 'Map';
		renderMinimap(container, state);
		overlay.classList.remove('hidden');
	};
	const hide = () => overlay.classList.add('hidden');

	trigger.addEventListener('click', open);
	closeBtn.addEventListener('click', hide);

	return () => {
		trigger.removeEventListener('click', open);
		closeBtn.removeEventListener('click', hide);
	};
}

/**
 * Build the minimap DOM into `container`. Replaces any previous contents.
 *
 * @param {HTMLElement} container
 * @param {State} state
 */
export function renderMinimap(container, state) {
	container.replaceChildren();
	const { level, visitedRooms, currentRoomId } = state;

	/** @type {ParsedRoom[]} */
	const visited = [];
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (const id of visitedRooms) {
		const room = level.rooms[id];
		if (!room) continue;
		visited.push(room);
		if (room.mapX < minX) minX = room.mapX;
		if (room.mapX > maxX) maxX = room.mapX;
		if (room.mapY < minY) minY = room.mapY;
		if (room.mapY > maxY) maxY = room.mapY;
	}

	if (visited.length === 0) {
		const empty = document.createElement('p');
		empty.className = 'minimap-empty';
		empty.textContent = 'No rooms explored yet.';
		container.appendChild(empty);
		return;
	}

	const cols = maxX - minX + 1;
	const rows = maxY - minY + 1;

	const grid = document.createElement('div');
	grid.className = 'minimap-grid';
	grid.style.setProperty('--mm-cols', String(cols));
	grid.style.setProperty('--mm-rows', String(rows));

	for (const room of visited) {
		const cell = document.createElement('div');
		cell.className = 'minimap-room';
		cell.style.gridColumn = String(room.mapX - minX + 1);
		cell.style.gridRow = String(room.mapY - minY + 1);
		if (room.id === currentRoomId) {
			cell.classList.add('current');
			cell.textContent = '🦞';
			cell.setAttribute('aria-label', `Current room ${room.id}`);
		} else {
			cell.setAttribute('aria-label', `Visited room ${room.id}`);
		}

		// Door stubs on edges where the neighbor is also visited. The stub spans
		// the grid-gap so the two adjacent cells appear connected.
		for (const door of room.doors) {
			if (!visitedRooms.has(door.destRoomId)) continue;
			const edge = doorEdge(room, door);
			if (!edge) continue;
			const stub = document.createElement('div');
			stub.className = `minimap-door minimap-door-${edge}`;
			cell.appendChild(stub);
		}

		grid.appendChild(cell);
	}

	container.appendChild(grid);
}

/**
 * @param {ParsedRoom} room
 * @param {import('./world.js').DoorInstance} door
 * @returns {'up' | 'down' | 'left' | 'right' | null}
 */
function doorEdge(room, door) {
	if (door.x === room.w - 1) return 'right';
	if (door.x === 0) return 'left';
	if (door.y === room.h - 1) return 'down';
	if (door.y === 0) return 'up';
	return null;
}
