import {writeFileSync} from 'node:fs';
const raw=process.env.PUPPY_SERVER_ORIGIN;
if(!raw)throw Error('Set PUPPY_SERVER_ORIGIN to the HTTPS origin of your own deployment.');
const u=new URL(raw);
if(u.protocol!=='https:'||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!u.hostname||! /^[a-z0-9.-]+$/i.test(u.hostname))throw Error('Expected HTTPS origin with no path, user info, or custom port.');
writeFileSync(process.argv[2],`package com.yourpuppy.social;\nfinal class OriginConfig {\n static final String ORIGIN=${JSON.stringify(u.origin)};\n static final String HOST=${JSON.stringify(u.hostname)};\n private OriginConfig(){}\n}\n`);
