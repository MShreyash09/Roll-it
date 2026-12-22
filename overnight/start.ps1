$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public static class OvernightPower {
    [DllImport("kernel32.dll")]
    public static extern uint SetThreadExecutionState(uint flags);
}
"@
if ([OvernightPower]::SetThreadExecutionState(2147483649) -eq 0) { throw 'Sleep prevention unavailable' }
try {
  node overnight/run.mjs six-hours
  if ($LASTEXITCODE -ne 0) { throw 'Check campaign summary and error log' }
} finally {
  [void][OvernightPower]::SetThreadExecutionState(2147483648)
}
