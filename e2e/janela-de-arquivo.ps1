# Preenche ou cancela a janela de arquivos do Windows, sem usar o mouse nem o teclado de quem esta no PC.
param([int]$AppId, [string]$Title, [string]$Path = "")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr w, string text);
[DllImport("user32.dll")]
public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
[DllImport("user32.dll")]
public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
'@
$EM_SETSEL = 0x00B1
$EM_REPLACESEL = 0x00C2
$BM_CLICK = 0x00F5

$auto = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
function Find-Element($from, $class, [string[]]$ids, $name) {
  $match = New-Object System.Windows.Automation.PropertyCondition $auto::ClassNameProperty, $class
  foreach ($item in $from.FindAll($scope::Subtree, $match)) {
    if (($ids -and $item.Current.AutomationId -in $ids) -or ($name -and $item.Current.Name -eq $name)) { return $item }
  }
}

# O campo do nome tem um codigo ao salvar (1001) e outro ao abrir (1148). Os botoes sao 1 (OK) e 2 (Cancelar).
$owned = New-Object System.Windows.Automation.PropertyCondition $auto::ProcessIdProperty, $AppId
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 100
  foreach ($top in $auto::RootElement.FindAll($scope::Children, $owned)) {
    $window = Find-Element $top "#32770" $null $Title
    if (-not $window) { continue }
    $edit = Find-Element $window "Edit" @("1001", "1148")
    $button = Find-Element $window "Button" $(if ($Path) { "1" } else { "2" })
    if (-not $edit -or -not $button) { continue }
    $edit.Current.Name
    if ($Path) {
      # Troca o texto como se fosse digitado: a janela ignora um texto que so aparece no campo.
      [void][Win.Api]::SendMessage($edit.Current.NativeWindowHandle, $EM_SETSEL, 0, -1)
      [void][Win.Api]::SendMessage($edit.Current.NativeWindowHandle, $EM_REPLACESEL, 1, $Path)
      Start-Sleep -Milliseconds 150
      if ($edit.Current.Name -ne $Path) { throw "o campo ficou com: $($edit.Current.Name)" }
    }
    [void][Win.Api]::PostMessage($button.Current.NativeWindowHandle, $BM_CLICK, 0, 0)
    exit 0
  }
}
throw "a janela nao apareceu"
