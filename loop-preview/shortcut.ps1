$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class LoopShortcut {
  [DllImport("user32.dll", SetLastError=true)]
  public static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
  [DllImport("user32.dll")]
  public static extern bool UnregisterHotKey(IntPtr hwnd, int id);
  [DllImport("user32.dll", EntryPoint="PeekMessageW")]
  static extern bool PeekMessage(IntPtr msg,IntPtr hwnd,uint min,uint max,uint remove);
  public static void Run(int parent,uint modifiers,uint key){
    var host=System.Diagnostics.Process.GetProcessById(parent);
    if(!RegisterHotKey(IntPtr.Zero,1,modifiers|0x4000,key)){
      Console.WriteLine("BUSY");return;
    }
    var msg=Marshal.AllocHGlobal(64);
    try {
      Console.WriteLine("READY");
      while(!host.WaitForExit(100)){
        if(PeekMessage(msg,IntPtr.Zero,0x312,0x312,1))Console.WriteLine("CAPTURE");
      }
    } finally {
      UnregisterHotKey(IntPtr.Zero,1);
      Marshal.FreeHGlobal(msg);
    }
  }
}
"@
[LoopShortcut]::Run([int]$env:LOOP_OWNER,[uint32]$env:LOOP_MOD,[uint32]$env:LOOP_KEY)
