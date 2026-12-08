// Baixa as faixas mais ouvidas de uma conta do Spotify (faz login se precisar).
// Uso: node fetch.mjs                 atualiza a conta ativa
//      node fetch.mjs --conta <id>    atualiza outra conta
//      node fetch.mjs --nova          conecta mais uma conta
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { listAccounts, startLogin, SpotifyError, topFile, updateAccount } from './lib/accounts.ts';

for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, '');
}

const args = process.argv.slice(2);
const asked = args.includes('--conta') ? args[args.indexOf('--conta') + 1] : null;
const { accounts, activeId } = await listAccounts();
const account = accounts.find(a => a.id === (asked ?? activeId));

if (asked !== null && !account) {
  console.error(`Conta não encontrada. Contas: ${accounts.map(a => `${a.id} (${a.name})`).join(', ') || 'nenhuma'}`);
  process.exit(1);
}

async function login() {
  const { url, done } = await startLogin('ao terminal');
  console.log('Abrindo o navegador para autorizar o Spotify...\nSe não abrir, acesse:\n' + url);
  execFile('rundll32', ['url.dll,FileProtocolHandler', url]);
  const status = await done;
  if (status.state !== 'done') throw new Error(status.error ?? 'Login cancelado.');
  console.log(`Conta "${status.name}" conectada e agora ativa.`);
}

try {
  if (args.includes('--nova') || !account) await login();
  else {
    try {
      await updateAccount(account.id);
      console.log(`Conta "${account.name}" atualizada em ${topFile(account.id)}`);
    } catch (e) {
      if (!(e instanceof SpotifyError) || e.code !== 'expired') throw e;
      console.log(e.message);
      await login();
    }
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
