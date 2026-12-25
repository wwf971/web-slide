// A local reader and writer for the virtual folder described in doc/slide-folder.md.
// Inputs stay untouched. An output file or directory must be new.
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { slideFileRead, slideFolderBuild, slideFolderLegacy, slideFolderOpen, slideYamlRead } from '../comp-mdx/project/slide-folder.js';

async function directoryRead(root) {
	const files = new Map();
	if (!(await lstat(root)).isDirectory()) throw new Error('Expected a directory');
	async function list(prefix) {
		for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
			const name = prefix + item.name;
			if (item.isDirectory() && (name === 'pages' || name === 'assets')) await list(name + '/');
			else if (item.isFile()) files.set(name, () => readFile(join(root, name)));
			else throw new Error('Unexpected directory, link or special file: ' + name);
		}
	}
	await list('');
	return slideFolderOpen(files);
}

async function run([command, source, destination, ...extra]) {
	if (!source || extra.length || (command === 'check' ? destination : !['split', 'join'].includes(command) || !destination)) {
		throw new Error('Usage: node script-page/slide-folder.mjs split project.yaml new-directory | check directory | join directory new-project.yaml');
	}
	if (command === 'split') {
		const files = await slideFolderBuild(slideYamlRead(await readFile(source), source));
		await mkdir(destination, { mode: 0o700 });
		for (const directory of ['pages', 'assets']) await mkdir(join(destination, directory), { mode: 0o700 });
		// Write the root last so a failed export cannot be mistaken for a complete project.
		for (const name of [...files.keys()].reverse()) {
			await writeFile(join(destination, name), await slideFileRead(files.get(name), name), { mode: 0o600, flag: 'wx' });
		}
		return;
	}
	const folder = await directoryRead(source);
	if (command === 'join') {
		await writeFile(destination, await slideFolderLegacy(folder), { mode: 0o600, flag: 'wx' });
	} else {
		for (const [name, asset] of folder.assets) await slideFileRead(asset.bytes, name);
		console.log(folder.project.sceneList.length, 'pages,', folder.assets.size, 'assets');
	}
}

run(process.argv.slice(2)).catch(error => {
	console.error(error.message);
	process.exitCode = 1;
});
