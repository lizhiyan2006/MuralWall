# MURAL - connected display reader
# Reads active display parameters only (resolution, EDID size, refresh, primary flag).
# Deliberately does NOT return or import desktop positions.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$source = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public class MuralDisplayNative
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DISPLAY_DEVICE
    {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DEVMODE
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    public class DisplayRecord
    {
        public int AdapterIndex;
        public string AdapterName;
        public string AdapterString;
        public string DeviceName;
        public string MonitorDeviceId;
        public string MonitorName;
        public string DeviceKey;
        public int Width;
        public int Height;
        public int Refresh;
        public bool Primary;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool EnumDisplayDevices(string lpDevice, uint iDevNum, ref DISPLAY_DEVICE lpDisplayDevice, uint dwFlags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    public static DisplayRecord[] GetDisplays()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        var list = new System.Collections.Generic.List<DisplayRecord>();
        for (uint i = 0; i < 24; i++)
        {
            var adapter = new DISPLAY_DEVICE();
            adapter.cb = Marshal.SizeOf(adapter);
            if (!EnumDisplayDevices(null, i, ref adapter, 0)) break;
            // DISPLAY_DEVICE_ATTACHED_TO_DESKTOP
            if ((adapter.StateFlags & 1) == 0) continue;

            var monitor = new DISPLAY_DEVICE();
            monitor.cb = Marshal.SizeOf(monitor);
            bool hasMonitor = EnumDisplayDevices(adapter.DeviceName, 0, ref monitor, 0);

            var mode = new DEVMODE();
            mode.dmSize = (short)Marshal.SizeOf(mode);
            if (!EnumDisplaySettings(adapter.DeviceName, -1, ref mode)) continue;

            list.Add(new DisplayRecord {
                AdapterIndex = (int)i,
                AdapterName = adapter.DeviceName ?? "",
                AdapterString = adapter.DeviceString ?? "",
                DeviceName = adapter.DeviceName ?? "",
                MonitorDeviceId = hasMonitor ? (monitor.DeviceID ?? "") : "",
                MonitorName = hasMonitor ? (monitor.DeviceString ?? "") : "",
                DeviceKey = hasMonitor ? (monitor.DeviceKey ?? "") : "",
                Width = mode.dmPelsWidth,
                Height = mode.dmPelsHeight,
                Refresh = mode.dmDisplayFrequency,
                Primary = (adapter.StateFlags & 4) != 0
            });
        }
        return list.ToArray();
    }
}
'@

function Get-NiceRatio {
    param([int]$Width, [int]$Height)
    if ($Width -le 0 -or $Height -le 0) { return [ordered]@{ w = 16; h = 9 } }
    $long = [Math]::Max($Width, $Height)
    $short = [Math]::Min($Width, $Height)
    $ratio = $long / $short

    $presets = @(
        @{ w = 16; h = 9 },
        @{ w = 16; h = 10 },
        @{ w = 21; h = 9 },
        @{ w = 32; h = 9 },
        @{ w = 4; h = 3 },
        @{ w = 3; h = 2 },
        @{ w = 5; h = 4 }
    )
    $best = $null
    $bestDiff = [double]::MaxValue
    foreach ($p in $presets) {
        $d = [Math]::Abs(($p.w / $p.h) - $ratio)
        if ($d -lt $bestDiff) { $bestDiff = $d; $best = $p }
    }
    if ($bestDiff -le 0.01) {
        return [ordered]@{ w = $best.w; h = $best.h }
    }

    $a = $long; $b = $short
    while ($b -ne 0) { $t = $b; $b = $a % $b; $a = $t }
    $g = [Math]::Max(1, $a)
    return [ordered]@{ w = [int]($long / $g); h = [int]($short / $g) }
}

function Get-EdidInfo {
    param([byte[]]$Bytes)
    if ($null -eq $Bytes -or $Bytes.Length -lt 128) { return $null }
    if ($Bytes[0] -ne 0x00 -or $Bytes[1] -ne 0xFF -or $Bytes[2] -ne 0xFF -or $Bytes[3] -ne 0xFF) { return $null }

    $mfg = ''
    try {
        $packed = ([int]$Bytes[8] -shl 8) -bor [int]$Bytes[9]
        $mfg = [string]([char]((($packed -shr 10) -band 0x1F) + 64)) +
               [string]([char]((($packed -shr 5) -band 0x1F) + 64)) +
               [string]([char](($packed -band 0x1F) + 64))
    } catch { }

    $name = ''
    foreach ($offset in 54, 72, 90, 108) {
        if ($Bytes[$offset] -eq 0 -and $Bytes[$offset + 1] -eq 0 -and $Bytes[$offset + 3] -eq 0xFC) {
            $chars = @()
            for ($k = 5; $k -lt 18; $k++) {
                if ($Bytes[$offset + $k] -eq 0x0A -or $Bytes[$offset + $k] -eq 0x00) { break }
                $chars += [char]$Bytes[$offset + $k]
            }
            $name = (-join $chars).Trim()
            break
        }
    }

    $serial = ''
    foreach ($offset in 54, 72, 90, 108) {
        if ($Bytes[$offset] -eq 0 -and $Bytes[$offset + 1] -eq 0 -and $Bytes[$offset + 3] -eq 0xFF) {
            $chars = @()
            for ($k = 5; $k -lt 18; $k++) {
                if ($Bytes[$offset + $k] -eq 0x0A -or $Bytes[$offset + $k] -eq 0x00) { break }
                $chars += [char]$Bytes[$offset + $k]
            }
            $serial = (-join $chars).Trim()
            break
        }
    }

    $productCode = [string]$Bytes[11].ToString('X2') + [string]$Bytes[10].ToString('X2')
    return [pscustomobject]@{
        Manufacturer = $mfg
        ProductCode = $productCode
        Name = $name
        Serial = $serial
        WidthCm = [int]$Bytes[21]
        HeightCm = [int]$Bytes[22]
    }
}

function Get-MonitorEdid {
    param([string]$Model, [string]$DeviceKey)

    if ([string]::IsNullOrWhiteSpace($Model)) { return $null }

    $driverRef = $null
    $m = [regex]::Match($DeviceKey, '\\Class\\(\{[0-9a-fA-F\-]+\})\\(\d{4})$')
    if ($m.Success) { $driverRef = ($m.Groups[1].Value + '\' + $m.Groups[2].Value) }

    $instances = @()
    try {
        $instances = @(Get-ChildItem "HKLM:\SYSTEM\CurrentControlSet\Enum\DISPLAY\$Model" -ErrorAction Stop)
    } catch { return $null }

    $match = $null
    foreach ($inst in $instances) {
        $props = Get-ItemProperty $inst.PSPath -ErrorAction SilentlyContinue
        if ($null -eq $props) { continue }
        $driver = [string]$props.Driver
        if ($driverRef -and $driver -eq $driverRef) { $match = $inst; break }
    }
    if ($null -eq $match -and $instances.Count -eq 1) { $match = $instances[0] }
    if ($null -eq $match) { return $null }

    $edidPath = Join-Path $match.PSPath 'Device Parameters'
    $bytes = (Get-ItemProperty $edidPath -Name EDID -ErrorAction SilentlyContinue).EDID
    $info = Get-EdidInfo -Bytes $bytes
    if ($null -eq $info) { return $null }
    $info | Add-Member -NotePropertyName InstanceId -NotePropertyValue $match.PSChildName
    return $info
}

try {
    Add-Type -TypeDefinition $source -Language CSharp
    $records = [MuralDisplayNative]::GetDisplays()
    $monitors = @()

    foreach ($r in $records) {
        $model = ''
        $mm = [regex]::Match($r.MonitorDeviceId, '^MONITOR\\([^\\]+)')
        if ($mm.Success) { $model = $mm.Groups[1].Value }

        $edid = $null
        try { $edid = Get-MonitorEdid -Model $model -DeviceKey $r.DeviceKey } catch { }

        $widthCm = 0
        $heightCm = 0
        $instanceId = ''
        $serial = ''
        if ($edid) {
            $widthCm = [int]$edid.WidthCm
            $heightCm = [int]$edid.HeightCm
            $instanceId = [string]$edid.InstanceId
            $serial = [string]$edid.Serial
        }

        $diagonal = $null
        $physicalWidthCm = $null
        $physicalHeightCm = $null
        if ($widthCm -gt 0 -and $heightCm -gt 0) {
            $physicalWidthCm = $widthCm
            $physicalHeightCm = $heightCm
            $diagonal = [Math]::Round(([Math]::Sqrt($widthCm * $widthCm + $heightCm * $heightCm) / 2.54), 2)
        }

        $ratio = Get-NiceRatio -Width $r.Width -Height $r.Height
        $orientation = if ($r.Width -ge $r.Height) { 'landscape' } else { 'portrait' }

        $friendlyName = ''
        if ($edid -and -not [string]::IsNullOrWhiteSpace($edid.Name)) { $friendlyName = $edid.Name }
        if ([string]::IsNullOrWhiteSpace($friendlyName)) { $friendlyName = $r.MonitorName }

        $manufacturer = if ($edid) { $edid.Manufacturer } else { $model }
        $displayName = $friendlyName
        if ([string]::IsNullOrWhiteSpace($displayName)) {
            $displayName = if ($model) { "$manufacturer $($r.AdapterIndex + 1)" } else { "Display $($r.AdapterIndex + 1)" }
        }

        $uid = if ($instanceId) { ($instanceId -replace '[^0-9A-Za-z]+', '-') } else { "adapter-$($r.AdapterIndex)" }
        $id = "dis-$model-$uid".Trim('-').ToLowerInvariant()

        $monitors += [ordered]@{
            id              = $id
            name            = $displayName
            manufacturer    = $manufacturer
            model           = $model
            serial          = $serial
            width           = [int]$r.Width
            height          = [int]$r.Height
            refresh         = [int]$r.Refresh
            primary         = [bool]$r.Primary
            orientation     = $orientation
            ratio           = [ordered]@{ w = [int]$ratio.w; h = [int]$ratio.h }
            diagonalInches  = $diagonal
            physicalWidthCm = $physicalWidthCm
            physicalHeightCm = $physicalHeightCm
            adapter         = $r.AdapterString
        }
    }

    $payload = [ordered]@{
        ok          = $true
        platform    = 'windows'
        readAt      = (Get-Date).ToString('o')
        count       = $monitors.Count
        monitors    = $monitors
        note        = 'Reads screen parameters only. Desktop positions are not read.'
    }
    $payload | ConvertTo-Json -Depth 8 -Compress
}
catch {
    $err = [ordered]@{
        ok    = $false
        error = $_.Exception.Message
        code  = 'DISPLAY_READ_FAILED'
    }
    $err | ConvertTo-Json -Depth 4 -Compress
    exit 0
}
