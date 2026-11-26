export function RecordTable({columns,rows}:{columns:string[];rows:React.ReactNode[][]}){
 return <div className="table-scroll"><table className="record-table">
  <thead><tr>{columns.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
  <tbody>{rows.map((row,index)=><tr key={index}>{row.map((cell,i)=><td key={i} data-label={columns[i]}>{cell}</td>)}</tr>)}</tbody>
 </table></div>;
}
