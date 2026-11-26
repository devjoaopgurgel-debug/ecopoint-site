import {Award, Globe, Leaf, Recycle, ShieldCheck, Sprout} from 'lucide-react';

const marks={
 iniciante:Sprout,
 reciclador:Recycle,
 guardiao:ShieldCheck,
 amigo:Globe,
 campeao:Award,
 embaixador:Leaf
};

export function BadgeMark({id}:{id:string}){
 const Mark=marks[id as keyof typeof marks]??Award;
 return <span className="badge-mark" aria-hidden="true"><Mark size={27} strokeWidth={1.75}/></span>;
}
