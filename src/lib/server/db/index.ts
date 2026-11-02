import { config } from '../config';
import { createDb } from './client';

// The pool connects lazily, so importing this module never touches the network.
const { db, pool } = createDb(config().DATABASE_URL);
export { db, pool };
