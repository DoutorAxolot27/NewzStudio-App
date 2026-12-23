# Apaga do cofre do Windows as entradas que os testes criaram, sem tocar em nenhuma outra. O cmdkey diz que apagou e nao apaga.
param([string]$Folder = "newzstudio-e2e-*")
$ErrorActionPreference = "Stop"
Add-Type -Namespace Win -Name Vault -MemberDefinition @'
[DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "CredDeleteW")]
public static extern bool CredDelete(string target, int type, int flags);
'@
foreach ($line in cmdkey /list) {
  if ($line -match "target=((canal|credencial|envio)\S*\.NewzStudio \((newzstudio-e2e-\w+)\))\s*$" -and $Matches[3] -like $Folder) {
    if (-not [Win.Vault]::CredDelete($Matches[1], 1, 0)) { throw "nao apagou: $($Matches[1])" }
  }
}
