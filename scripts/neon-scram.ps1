function New-EcopointScramVerifier([string]$Password) {
 $library = Join-Path (Split-Path $PSScriptRoot -Parent) 'node_modules\@embedded-postgres\windows-x64\native\bin'
 if (-not (Test-Path -LiteralPath (Join-Path $library 'libpq.dll'))) { throw 'Biblioteca cliente do PostgreSQL indisponivel. Instale dependencias opcionais do projeto.' }
 if (-not ('Ecopoint.Libpq' -as [type])) {
  Add-Type @'
using System;
using System.Runtime.InteropServices;
namespace Ecopoint {
 public static class Libpq {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool SetDllDirectory(string directory);
  [DllImport("libpq.dll", CallingConvention=CallingConvention.Cdecl, CharSet=CharSet.Ansi)]
  public static extern IntPtr PQconnectStart(string options);
  [DllImport("libpq.dll", CallingConvention=CallingConvention.Cdecl, CharSet=CharSet.Ansi)]
  public static extern IntPtr PQencryptPasswordConn(IntPtr conn, string password, string role, string algorithm);
  [DllImport("libpq.dll", CallingConvention=CallingConvention.Cdecl)]
  public static extern void PQfreemem(IntPtr ptr);
  [DllImport("libpq.dll", CallingConvention=CallingConvention.Cdecl)]
  public static extern void PQfinish(IntPtr conn);
 }
}
'@
 }
 if (-not [Ecopoint.Libpq]::SetDllDirectory($library)) { throw 'Falha ao localizar a biblioteca cliente do PostgreSQL.' }
 $conn = [IntPtr]::Zero
 $verifier = [IntPtr]::Zero
 try {
  # Invalid option gives libpq a local context without opening a network socket.
  $conn = [Ecopoint.Libpq]::PQconnectStart('ecopoint_local_only_option=1')
  if ($conn -eq [IntPtr]::Zero) { throw 'Falha ao inicializar o cliente PostgreSQL.' }
  $verifier = [Ecopoint.Libpq]::PQencryptPasswordConn($conn,$Password,'ecopoint_app','scram-sha-256')
  if ($verifier -eq [IntPtr]::Zero) { throw 'Falha ao preparar a credencial do aplicativo.' }
  return [Runtime.InteropServices.Marshal]::PtrToStringAnsi($verifier)
 } finally {
  if ($verifier -ne [IntPtr]::Zero) { [Ecopoint.Libpq]::PQfreemem($verifier) }
  if ($conn -ne [IntPtr]::Zero) { [Ecopoint.Libpq]::PQfinish($conn) }
  [void][Ecopoint.Libpq]::SetDllDirectory($null)
 }
}
