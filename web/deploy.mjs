// Prépare dist/ pour la production, puis l'envoie si une destination est donnée. Voir docs/deploy.md.
//   node deploy.mjs                               teste, construit et compresse, sans rien envoyer
//   node deploy.mjs moi@serveur:/srv/sareer/site  fait la même chose, puis envoie
import { execFileSync, execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';

const target = process.argv[2]?.replace(/\/*$/, '/');
if (target && !/^\w[\w.-]*@[\w.-]+:\/[\w./-]+$/.test(target)) throw new Error('Destination attendue : utilisateur@serveur:/dossier');
process.chdir(import.meta.dirname);

execSync('pnpm test && pnpm build', { stdio: 'inherit' });

// Compressé une fois ici : le VPS n'a pas à recompresser 21 Mo de WebAssembly à chaque visite.
await Promise.all(readdirSync('dist/assets').filter((file) => /\.(js|css|wasm)$/.test(file)).map(async (name) => {
  const content = readFileSync(`dist/assets/${name}`);
  writeFileSync(`dist/assets/${name}.br`, await promisify(brotliCompress)(content)); // qualité maximale par défaut
  writeFileSync(`dist/assets/${name}.gz`, await promisify(gzip)(content, { level: 9 }));
}));
console.log('dist/ est prêt.');

if (target) {
  const [server, folder] = target.split(':');
  execFileSync('ssh', [server, `mkdir -p ${folder}assets`], { stdio: 'inherit' }); // sans dossier, scp rangerait tout à plat
  // Les pages en dernier : elles ne désignent que des fichiers déjà arrivés. Rien n'est supprimé sur le serveur.
  execFileSync('scp', ['-r', 'dist/assets', target], { stdio: 'inherit' });
  execFileSync('scp', ['dist/index.html', 'dist/comment-ca-marche.html', target], { stdio: 'inherit' });
  console.log(`Envoyé vers ${target}`);
}
