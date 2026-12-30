import { entry } from './entry';
import { failure } from './error';

const args = process.argv.slice(2);
try {
  const status = await entry(args);
  if (status) {
    process.exitCode = status;
  }
} catch (error) {
  process.exitCode = 2;
  process.stderr.write(failure(error, args) + '\n');
}
