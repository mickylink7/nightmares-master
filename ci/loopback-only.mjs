import net from 'node:net';
import {syncBuiltinESMExports} from 'node:module';

const connect = net.Socket.prototype.connect;
const loopback = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
net.Socket.prototype.connect = function (...args) {
  const call = Array.isArray(args[0]) ? args[0] : args;
  const first = call[0];
  const options = typeof first === 'object' && first !== null
    ? first
    : {port: first, host: typeof call[1] === 'string' ? call[1] : 'localhost'};
  if (options.path || !/^\d+$/.test(String(options.port)) || !loopback.has(options.host ?? 'localhost')) {
    throw new Error('CI network guard: only TCP loopback is permitted');
  }
  return connect.apply(this, args);
};
syncBuiltinESMExports();
