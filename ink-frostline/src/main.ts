import './styles.css';
import { initWasm } from './wasm';

initWasm()
  .then(() => import('./game'))
  .then(({ bootGame }) => bootGame())
  .catch(err => console.error('WASM init failed:', err));
