// Both figures and their captions come from the same run on a small street grid.
import { figureSrc } from './research-figures.mjs';

const grid = [
	'.............',
	'..##....##.G.',
	'.....#..#....',
	'.##..#....##.',
	'.....###.....',
	'...#......#..',
	'.#.#..##..#..',
	'...#......#..',
	'.S...#..#....',
	'.....#.......',
];
const width = grid[0].length;
const cells = grid.join('');
const start = cells.indexOf('S'), goal = cells.indexOf('G');
const x = i => i % width, y = i => Math.floor(i / width);
const distance = (a, b) => Math.abs(x(a)-x(b)) + Math.abs(y(a)-y(b));

export function searchExample(useHeuristic) {
	const pending = new Set([start]), visited = new Set();
	const cost = Array(cells.length).fill(Infinity), parent = [];
	cost[start] = 0;
	const priority = i => cost[i] + (useHeuristic ? distance(i, goal) : 0);
	while (pending.size) {
		const [at] = [...pending].sort((a,b) => priority(a)-priority(b) || cost[b]-cost[a]);
		pending.delete(at);
		visited.add(at);
		if (at === goal) break;
		for (const to of [at+1,at-width,at-1,at+width]) {
			if (!cells[to] || cells[to] === '#' || distance(at,to) !== 1 || cost[to] <= cost[at]+1) continue;
			cost[to] = cost[at]+1;
			parent[to] = at;
			pending.add(to);
		}
	}
	if (!visited.has(goal)) throw new Error('No route to the destination');
	const points = [];
	for (let i = goal; i !== undefined; i = parent[i]) points.push([x(i)*24+12, y(i)*24+12]);
	const explored = useHeuristic ? '#c4e9dc' : '#d4e7fc';
	const tiles = [...cells].map((cell,i) => {
		const fill = cell === '#' ? '#87849f' : visited.has(i) ? explored : '#f2f1f7';
		return `<rect x="${x(i)*24+1}" y="${y(i)*24+1}" width="22" height="22" fill="${fill}"/>`;
	}).join('');
	const route = `<polyline points="${points.join(' ')}" fill="none" stroke="#393651" stroke-width="4"/>`;
	const markers = [start,goal].map(i => `<g transform="translate(${x(i)*24+12} ${y(i)*24+12})"><circle r="11" fill="#393651"/><text text-anchor="middle" y="5" font-family="sans-serif" fill="white" font-size="14" font-weight="bold">${cells[i]}</text></g>`).join('');
	return { count: visited.size, steps: cost[goal], src: figureSrc(tiles+route+markers, width*24, grid.length*24) };
}
