# Mouse de uma janela do Windows, comandado por linhas no stdin (uma resposta "ok" ou "error: ..." por linha):
#   window <título>     acha a janela e a traz para a frente
#   size <l> <a> <x> <y> posiciona e dimensiona a janela
#   glide <x> <y> <ms>  leva o cursor até (x, y) da janela, com aceleração suave
#   down | up           aperta | solta o botão esquerdo
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Pointer {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int a, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct Rect { public int L, T, R, B; }
  public struct Point { public int X, Y; }
}
"@

$MOVE = 1; $DOWN = 2; $UP = 4; $RESTORE = 9; $STEP_MS = 15
[Pointer]::SetProcessDPIAware() | Out-Null
$window = [IntPtr]::Zero

function Get-Origin {
  $r = New-Object Pointer+Rect
  [Pointer]::GetWindowRect($window, [ref]$r) | Out-Null
  return $r
}

function Invoke-Glide([int]$x, [int]$y, [int]$ms) {
  $r = Get-Origin
  $from = New-Object Pointer+Point
  [Pointer]::GetCursorPos([ref]$from) | Out-Null
  $toX = $r.L + $x; $toY = $r.T + $y
  $steps = [Math]::Max(1, [int]($ms / $STEP_MS))
  for ($i = 1; $i -le $steps; $i++) {
    $t = $i / $steps
    $ease = $t * $t * (3 - 2 * $t)
    [Pointer]::SetCursorPos([int]($from.X + ($toX - $from.X) * $ease), [int]($from.Y + ($toY - $from.Y) * $ease)) | Out-Null
    [Pointer]::mouse_event($MOVE, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds $STEP_MS
  }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $parts = $line.Split(" ", 2)
  $rest = if ($parts.Count -gt 1) { $parts[1] } else { "" }
  $n = $rest.Split(" ") | Where-Object { $_ -ne "" }
  try {
    switch ($parts[0]) {
      "window" {
        $window = [Pointer]::FindWindow([NullString]::Value, $rest)
        if ($window -eq [IntPtr]::Zero) { throw "janela '$rest' não encontrada" }
        [Pointer]::ShowWindow($window, $RESTORE) | Out-Null
        [Pointer]::SetForegroundWindow($window) | Out-Null
      }
      "size" { [Pointer]::SetWindowPos($window, [IntPtr]::Zero, [int]$n[2], [int]$n[3], [int]$n[0], [int]$n[1], 0) | Out-Null }
      "glide" { Invoke-Glide ([int]$n[0]) ([int]$n[1]) ([int]$n[2]) }
      "down" { [Pointer]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero) }
      "up" { [Pointer]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero) }
      default { throw "comando desconhecido: $($parts[0])" }
    }
    [Console]::Out.WriteLine("ok")
  } catch {
    [Console]::Out.WriteLine("error: $($_.Exception.Message)")
  }
  [Console]::Out.Flush()
}
