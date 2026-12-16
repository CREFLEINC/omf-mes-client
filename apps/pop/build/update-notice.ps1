# UTF-8 BOM 이 없으면 Windows PowerShell 5.1 이 한글과 베트남어를 깨뜨려 읽는다.
param(
  [string]$Lang = '',
  [int]$InstallerId = 0,
  [string]$AppExe = 'OMF-MES POP.exe',
  [int]$LateSeconds = 180
)

$ErrorActionPreference = 'SilentlyContinue'

if ($InstallerId -le 0) { exit }

$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\OMF-MES-POP-update-notice', [ref]$created)
if (-not $created) { exit }

Add-Type -Namespace OmfPop -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][OmfPop.Dpi]::SetProcessDPIAware()

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$probe = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero)
$scale = $probe.DpiX / 96
$probe.Dispose()

function Px([int]$Value) { return [int][Math]::Round($Value * $scale) }

$words = @{
  ko = @{
    Title = 'POP 업데이트 중입니다'
    Body = "수십 초 뒤에 자동으로 다시 켜집니다.`r`n단말을 끄거나 POP을 직접 켜지 마세요."
    LateTitle = '업데이트가 오래 걸리고 있습니다'
    LateBody = '관리자에게 알려 주세요.'
    Elapsed = '지난 시간'
    Close = '닫기'
  }
  vi = @{
    Title = 'Đang cập nhật POP'
    Body = "POP sẽ tự mở lại sau vài chục giây.`r`nKhông tắt máy trạm và không tự mở POP."
    LateTitle = 'Cập nhật đang mất nhiều thời gian'
    LateBody = 'Vui lòng báo cho quản trị viên.'
    Elapsed = 'Thời gian đã qua'
    Close = 'Đóng'
  }
}

function Get-Word([string]$Key, [string]$Joiner = "`r`n") {
  if ($words.ContainsKey($Lang)) { return $words[$Lang][$Key] }
  return $words.ko[$Key] + $Joiner + $words.vi[$Key]
}

$face = if ($Lang -eq 'ko') { 'Malgun Gothic' } else { 'Segoe UI' }
$ink = [System.Drawing.Color]::FromArgb(27, 27, 31)
$muted = [System.Drawing.Color]::FromArgb(74, 73, 83)
$red = [System.Drawing.Color]::FromArgb(201, 37, 44)
$width = Px 760
$gap = Px 14

function New-Text([float]$Size, [System.Drawing.FontStyle]$Style, [System.Drawing.Color]$Color) {
  $label = New-Object System.Windows.Forms.Label
  $label.AutoSize = $true
  $label.MaximumSize = New-Object System.Drawing.Size($width, 0)
  $label.Font = New-Object System.Drawing.Font($face, $Size, $Style)
  $label.ForeColor = $Color
  $label.Margin = New-Object System.Windows.Forms.Padding(0, 0, 0, $gap)
  return $label
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'OMF-MES POP'
$form.FormBorderStyle = 'FixedDialog'
$form.ControlBox = $false
$form.StartPosition = 'Manual'
$form.TopMost = $true
$form.BackColor = [System.Drawing.Color]::White

$panel = New-Object System.Windows.Forms.FlowLayoutPanel
$panel.FlowDirection = 'TopDown'
$panel.WrapContents = $false
$panel.AutoSize = $true
$panel.AutoSizeMode = 'GrowAndShrink'
$panel.Margin = New-Object System.Windows.Forms.Padding(0)
$panel.Location = New-Object System.Drawing.Point((Px 44), (Px 32))
$form.Controls.Add($panel)

$title = New-Text 26 Bold $ink
$title.Text = Get-Word 'Title'
$body = New-Text 16 Regular $muted
$body.Text = Get-Word 'Body'

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Style = 'Marquee'
$bar.MarqueeAnimationSpeed = 30
$bar.Size = New-Object System.Drawing.Size($width, (Px 14))
$bar.Margin = New-Object System.Windows.Forms.Padding(0, (Px 8), 0, (Px 18))

$timeRow = New-Object System.Windows.Forms.FlowLayoutPanel
$timeRow.FlowDirection = 'LeftToRight'
$timeRow.WrapContents = $false
$timeRow.AutoSize = $true
$timeRow.AutoSizeMode = 'GrowAndShrink'
$elapsed = New-Text 16 Regular $muted
$elapsed.Text = Get-Word 'Elapsed' ' / '
$elapsed.Anchor = 'Bottom'
$clock = New-Text 30 Bold $ink
$clock.Text = '0:00'
$timeRow.Controls.AddRange(@($elapsed, $clock))

$close = New-Object System.Windows.Forms.Button
$close.Text = Get-Word 'Close' ' / '
$close.Font = New-Object System.Drawing.Font($face, 14)
$close.AutoSize = $true
$close.Padding = New-Object System.Windows.Forms.Padding((Px 18), (Px 6), (Px 18), (Px 6))
$close.Visible = $false
$close.Add_Click({ $form.Close() })

$panel.Controls.AddRange(@($title, $body, $bar, $timeRow, $close))

function Set-FormBounds {
  $content = $panel.GetPreferredSize([System.Drawing.Size]::Empty)
  $form.ClientSize = New-Object System.Drawing.Size(($content.Width + (Px 88)), ($content.Height + (Px 68)))
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $left = $area.X + [int](($area.Width - $form.Width) / 2)
  $top = $area.Y + [int](($area.Height - $form.Height) / 2)
  $form.Location = New-Object System.Drawing.Point($left, $top)
}

Set-FormBounds

$appName = [System.IO.Path]::GetFileNameWithoutExtension($AppExe)
$started = [DateTime]::Now
$script:isLate = $false

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.Add_Tick({
  $seconds = [int][Math]::Floor(([DateTime]::Now - $started).TotalSeconds)
  $clock.Text = '{0}:{1:00}' -f [Math]::Floor($seconds / 60), ($seconds % 60)

  if (-not $script:isLate -and $seconds -ge $LateSeconds) {
    $script:isLate = $true
    $title.Text = Get-Word 'LateTitle'
    $title.ForeColor = $red
    $body.Text = Get-Word 'LateBody'
    $close.Visible = $true
    Set-FormBounds
  }

  if ($null -eq (Get-Process -Id $InstallerId -ErrorAction SilentlyContinue)) {
    $shown = Get-Process -Name $appName -ErrorAction SilentlyContinue |
      Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }
    if ($shown) {
      $timer.Stop()
      $form.Close()
    }
  }
})

$form.Add_Shown({
  $form.Activate()
  $timer.Start()
})

[System.Windows.Forms.Application]::Run($form)
$mutex.ReleaseMutex()
