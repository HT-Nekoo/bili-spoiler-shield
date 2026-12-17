<#
.SYNOPSIS
  一键将 B站防剧透盾 源码打包为纯净的发布版 ZIP 压缩包。
.DESCRIPTION
  自动读取 manifest.json 中的版本号，仅包含扩展运行与开源许可所需文件，
  压缩包根目录直接放置 manifest.json，可直接解压加载或上传至 Microsoft Edge 加载项商店 / GitHub Releases。
#>

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$projectRoot = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $projectRoot "manifest.json"
$manifest = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
$version = $manifest.version

$zipName = "bili-spoiler-shield-v$version.zip"
$zipPath = Join-Path $projectRoot $zipName

if (Test-Path $zipPath) {
  Remove-Item -Force $zipPath
}

$includeFiles = @(
  "manifest.json",
  "i18n.js",
  "background.js",
  "content.js",
  "comments.js",
  "styles.css",
  "popup.html",
  "popup.css",
  "popup.js",
  "LICENSE",
  "README.md",
  "README_EN.md",
  "icons/icon16.png",
  "icons/icon48.png",
  "icons/icon128.png"
)

$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($rel in $includeFiles) {
    $src = Join-Path $projectRoot ($rel -replace '/', '\')
    if (-not (Test-Path $src)) {
      throw "缺少待打包文件: $rel"
    }
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip,
      $src,
      $rel,
      [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
  }
} finally {
  $zip.Dispose()
}

$info = Get-Item $zipPath
Write-Host "打包完成: $($info.FullName) ($([Math]::Round($info.Length / 1KB, 1)) KB)" -ForegroundColor Green
