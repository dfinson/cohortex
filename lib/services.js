// Names of the login services earlier releases created for Basic Memory. The installer stops and removes them.

export const launchAgentLabel = "com.cohortex.basic-memory";
export const systemdUnitName = "cohortex-memory.service";
export const windowsTaskName = "Cohortex Basic Memory";

export const psLiteral = (text) => `'${text.replace(/'/g, "''")}'`;

export function windowsStopScript(memoryCommand, environmentDirectory) {
  return `$ErrorActionPreference = "Stop"
$processes = @(Get-CimInstance Win32_Process)
$exe = ${psLiteral(memoryCommand)}
$environment = ${psLiteral(`${environmentDirectory}\\`)}
$owned = @($processes | Where-Object {
  $_.ExecutablePath -and ($_.ExecutablePath -ieq $exe -or $_.ExecutablePath.StartsWith($environment, [StringComparison]::OrdinalIgnoreCase))
})
# Capture descendants before stopping the task: its interpreter redirector can exit before its children.
for ($index = 0; $index -lt $owned.Count; $index++) {
  $parentId = $owned[$index].ProcessId
  $owned += @($processes | Where-Object { $_.ParentProcessId -eq $parentId -and $_.ProcessId -notin $owned.ProcessId })
}
if (Get-ScheduledTask -TaskName ${psLiteral(windowsTaskName)} -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName ${psLiteral(windowsTaskName)}
}
foreach ($original in $owned) {
  $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($original.ProcessId)"
  if ($current -and $current.CreationDate -eq $original.CreationDate) {
    try { Stop-Process -Id $current.ProcessId -Force -ErrorAction Stop }
    catch {
      if (Get-Process -Id $current.ProcessId -ErrorAction SilentlyContinue) { throw }
    }
  }
}
`;
}
