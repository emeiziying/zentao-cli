import {errorToJson} from './errors.ts';

export interface Writer {
  write(chunk: string): void;
}

export function writeJson(writer: Writer, value: unknown, pretty: boolean): void {
  writer.write(JSON.stringify(value, null, pretty ? 2 : 0) + '\n');
}

export function writeError(writer: Writer, error: unknown, pretty: boolean): void {
  writeJson(writer, errorToJson(error), pretty);
}
