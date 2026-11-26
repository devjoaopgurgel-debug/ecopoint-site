'use client';
import {useState} from 'react';
import {Eye,EyeOff} from 'lucide-react';
export function PasswordField({name,label,fresh=false,hint=false}:{name:string;label:string;fresh?:boolean;hint?:boolean}){
 const [visible,setVisible]=useState(false);
 return <div className="password-field">
 <label htmlFor={'pwd-'+name}>{label}</label>
 <div className="password-input"><input id={'pwd-'+name} name={name} type={visible?'text':'password'} autoComplete={fresh?'new-password':'current-password'} minLength={fresh?10:undefined} maxLength={128} aria-describedby={hint?'pwd-hint-'+name:undefined} required/><button aria-label={(visible?'Ocultar ':'Mostrar ')+label.toLowerCase()} aria-pressed={visible} type="button" onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button></div>
 {hint&&<small id={'pwd-hint-'+name}>Use ao menos 10 caracteres. Uma frase longa e exclusiva é mais segura.</small>}
 </div>;
}
