'use client';
import {useState} from 'react';
export function CopyCode({code}:{code:string}){const [message,set]=useState('');return <div><button onClick={async()=>{try{await navigator.clipboard.writeText(code);set('Código copiado.');}catch{set('Selecione e copie o código exibido.');}}}>Copiar código</button><span role="status" className="ml-3">{message}</span></div>;}
