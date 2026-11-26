export const demonstrationGrams={PET:38,METAL:24,PAPEL:15} as const;
export function pointsFor(grams:number,gramsPerPoint:number){
 if(!Number.isSafeInteger(grams)||grams<1||!Number.isSafeInteger(gramsPerPoint)||gramsPerPoint<1)throw new RangeError('Peso ou regra inválida.');
 return Math.floor(grams/gramsPerPoint);
}
