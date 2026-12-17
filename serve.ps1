param([switch]$NoBrowser,[int]$Port=5188)
$ErrorActionPreference='Stop'
$folder=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'dist')).Path
if (-not (Test-Path -LiteralPath (Join-Path $folder 'index.html'))) { throw 'Missing dist/index.html. Run npm run build or extract the complete distribution.' }
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Threading;
public class CarLabStatic {
 static string path;
 static TcpListener srv;
 public static void Start(string folder,int port) {
  path = Path.GetFullPath(folder)+Path.DirectorySeparatorChar;
  srv = new TcpListener(IPAddress.Loopback,port);
  srv.Start();
 }
 public static void Serve() {
  while(srv.Pending()) {
   TcpClient client=srv.AcceptTcpClient();
   ThreadPool.QueueUserWorkItem(Reply,client);
  }
 }
 static string Mime(string file) {
  switch(Path.GetExtension(file).ToLowerInvariant()) {
   case ".html":return "text/html; charset=utf-8";
   case ".css":return "text/css";
   case ".js":return "text/javascript";
   case ".wasm":return "application/wasm";
   case ".json":return "application/json";
   case ".zip":return "application/zip";
   default:return "application/octet-stream";
  }
 }
 static void Reply(object state) {
  using(TcpClient tcp=(TcpClient)state) try {
   tcp.ReceiveTimeout=4000;
   using(NetworkStream s=tcp.GetStream()) {
    StreamReader reader=new StreamReader(s,Encoding.ASCII);
    string req=reader.ReadLine();
    if(String.IsNullOrEmpty(req))return;
    string[] words=req.Split(' ');
    if(words.Length<2||words[0]!="GET")return;
    for(int i=0;i<60;i++){if(String.IsNullOrEmpty(reader.ReadLine()))break;}
    string rel=Uri.UnescapeDataString(words[1].Split('?')[0]).TrimStart('/');
    if(rel.Length==0)rel="index.html";
    if(rel.Contains(":")||rel.Contains("..")||rel.Contains("\\"))return;
    string file=Path.GetFullPath(Path.Combine(path,rel));
    bool found=file.StartsWith(path,StringComparison.OrdinalIgnoreCase)&&File.Exists(file);
    byte[] bytes=found?File.ReadAllBytes(file):new byte[0];
    byte[] header=Encoding.ASCII.GetBytes("HTTP/1.1 "+(found?"200 OK":"404 Not Found")+"\r\nContent-Type: "+Mime(file)+"\r\nContent-Length: "+bytes.Length+"\r\nCross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n");
    s.Write(header,0,header.Length);s.Write(bytes,0,bytes.Length);
   }
  }catch{}
 }
}
'@
while ($true) {
 $url="http://127.0.0.1:$Port/"
 try {
  [CarLabStatic]::Start($folder,$Port)
  break
 } catch {
  $existing=Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
  if ($existing.Content -match 'CARLAB 3\.2' -and -not $NoBrowser) { Start-Process -FilePath $url; exit 0 }
  if ($Port -eq 5188 -and $existing.Content -match 'CARLAB 3\.1') {
   Write-Host "CARLAB 3.1 is active. Using 5189 with separate browser storage."
   $Port=5189
   continue
  }
  throw 'Port already in use. Choose a different -Port.'
 }
}
Write-Host "CARLAB  $url  |  Keep this window open. Press Ctrl+C to stop."
if (-not $NoBrowser) { Start-Process -FilePath $url }
while ($true) { [CarLabStatic]::Serve(); Start-Sleep -Milliseconds 12 }
