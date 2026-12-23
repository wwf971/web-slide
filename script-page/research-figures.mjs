// Original vector figures for the fictional navigation studies. Both have
// the same 520 × 204 frame, so either may be replaced by a field photograph.
export const route = `<rect width="520" height="204" fill="#f3f1fa"/>
<path fill="#e5dff5" d="M0 0H136V109H0ZM0 140H135V204H0ZM166 140H292V204H166ZM333 0H520V48H333ZM333 80H437V204H333Z"/>
<path fill="#d4ebe3" d="M167 0H262L200 109H167ZM471 82H520V204H471Z"/>
<path fill="#f9eac0" d="M304 0L241 109H294V0ZM332 83H434V140H332Z"/>
<path stroke="white" stroke-width="24" fill="none" d="M0 124H314V0M150 0V204M214 124L286 0M313 64H520M454 64V204M313 124V204"/>
<path fill="none" stroke="#555179" stroke-width="5" d="M50 124H314V64H454"/>
<path fill="#555179" d="M92 116L104 124L92 132ZM314 83L322 95H306ZM396 56L408 64L396 72Z"/>
<g fill="#393651" font-family="sans-serif" font-weight="bold" font-size="15" text-anchor="middle">
<circle cx="50" cy="124" r="7"/><circle cx="454" cy="64" r="7"/>
<text x="50" y="100">駅</text><text x="454" y="35">商店街</text>
<text x="150" y="171">A</text><text x="314" y="171">B</text><text x="348" y="37">C</text>
</g>
<g stroke="white" stroke-width="2"><circle cx="150" cy="124" r="8" fill="#8176b0"/><circle cx="314" cy="124" r="17" fill="#ed9c99"/><circle cx="314" cy="64" r="10" fill="#8176b0"/></g>`;

export const corner = `<rect width="520" height="204" fill="#dfedf9"/>
<path fill="#c5ddd7" d="M0 97L110 27L220 97L360 49L520 90V150H0Z"/>
<path fill="#e2deee" d="M0 126H520V204H0Z"/>
<path fill="#fff" d="M0 165L242 135L520 148V156L0 178ZM214 130H244L372 204H266Z"/>
<path fill="#b8afd7" d="M0 60L122 86V135L0 149ZM131 90L177 100V129L131 134Z"/>
<path fill="#fff1cd" d="M246 64L396 25V142L246 127Z"/>
<path fill="#e9d8af" d="M396 25L520 50V134L396 142Z"/>
<path fill="#928bae" d="M261 99L312 95V131L261 127ZM322 94L380 89V137L322 132ZM411 92L510 96V130L411 136Z"/>
<path fill="#fff" d="M248 82L396 61L427 86L234 102Z"/>
<path fill="#c77277" d="M248 82L268 79L256 100L234 102ZM289 76L313 73L308 96L281 98ZM334 70L356 67L367 91L338 94ZM378 64L396 61L427 86L397 89Z"/>
<path fill="#514b6d" d="M204 33H209V137H204Z"/>
<g stroke="#514b6d" stroke-width="4"><circle cx="206" cy="52" r="21" fill="white"/><path d="M206 39V52L216 55" fill="none"/></g>
<g fill="#fff"><path d="M43 184L84 182L69 204H22ZM103 181L134 180L130 204H92ZM151 179L180 177L187 204H152ZM195 176L220 175L240 204H209Z"/></g>`;

export function figureSrc(content, width = 520, height = 204) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
	return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
