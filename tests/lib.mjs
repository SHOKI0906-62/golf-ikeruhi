import fs from 'node:fs';
export const ADMIN='admin@example.com';
export const rules=fs.readFileSync(new URL('../rules/firestore.rules',import.meta.url),'utf8').replaceAll('__ADMIN_EMAIL__',ADMIN);
export const jst=(n=0)=>new Date(Date.now()+9*36e5+n*864e5).toISOString().slice(0,10);
