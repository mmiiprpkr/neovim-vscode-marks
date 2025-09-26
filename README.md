# Enhanced Neovim Marks for VSCode

This extension provides a better interface for viewing and navigating Neovim marks in VSCode.

## Features

- 🔖 View all Neovim marks in a beautiful quick pick list
- 🌐 Support for local (a-z), global (A-Z, 0-9), and special marks
- 📝 Preview code content for each mark
- 🔍 Fuzzy search through marks
- ⌨️ Keyboard shortcuts for quick access
- 🎯 Click to jump to any mark
- 📊 Status bar indicator showing mark count

## Requirements

- VSCode Neovim extension must be installed and active

## Usage

### Commands

- `Ctrl+Shift+M` (Cmd+Shift+M on Mac) - Show all marks
- `Ctrl+Shift+S` (Cmd+Shift+S on Mac) - Set a new mark
- `Ctrl+Shift+D` (Cmd+Shift+D on Mac) - Go to specific mark

### From Command Palette

- `Enhanced Marks: Show Neovim Marks`
- `Enhanced Marks: Set Neovim Mark`
- `Enhanced Marks: Go to Neovim Mark`
- `Enhanced Marks: Delete Neovim Mark`

## Configuration
```json
{
  "enhanced-marks.maxTextLength": 80,
  "enhanced-marks.showLineNumbers": true,
  "enhanced-marks.showFilePath": true,
  "enhanced-marks.groupByType": true,
  "enhanced-marks.autoRefresh": true
}
