import {createHash} from 'node:crypto';
export const materials=['PET','METAL','PAPEL'] as const;
export type Material=(typeof materials)[number];
export class OperationError extends Error { constructor(message:string,readonly status=409){super(message);} }
export const secretHash=(value:string)=>createHash('sha256').update(value).digest('hex');
