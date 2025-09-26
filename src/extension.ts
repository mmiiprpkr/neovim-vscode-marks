// src/extension.ts
import * as vscode from 'vscode';
import * as path from 'path';

interface NeovimMark {
    key: string;
    line: number;
    column: number;
    file: string;
    text: string;
    type: 'local' | 'global' | 'special';
}

interface MarkQuickPickItem extends vscode.QuickPickItem {
    mark: NeovimMark;
    kind?: vscode.QuickPickItemKind;
}

class NeovimMarksViewer {
    private statusBarItem: vscode.StatusBarItem;
    public outputChannel: vscode.OutputChannel;
    private decorationType: vscode.TextEditorDecorationType;
    private markDecorationTypes: Map<string, vscode.TextEditorDecorationType> = new Map();
    private marks: Map<string, NeovimMark> = new Map();
    private refreshInterval: NodeJS.Timeout | undefined;
    private context: vscode.ExtensionContext;
    private manualMarks: Map<string, NeovimMark> = new Map();

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.outputChannel = vscode.window.createOutputChannel('Neovim Marks Viewer');

        // Load manual marks from storage
        this.loadManualMarks();

        // Create decoration type for mark indicators in gutter
        this.decorationType = vscode.window.createTextEditorDecorationType({
            overviewRulerColor: 'rgba(21, 126, 251, 0.7)',
            overviewRulerLane: vscode.OverviewRulerLane.Left,
            gutterIconPath: '', // Will be set dynamically
            gutterIconSize: 'contain',
        });

        // Create status bar item
        this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
        this.statusBarItem.command = 'neovim-marks.showMarks';
        this.statusBarItem.text = '$(bookmark) Marks';
        this.statusBarItem.tooltip = 'Show Neovim Marks (Ctrl+Shift+M)';
        this.statusBarItem.show();

        context.subscriptions.push(this.statusBarItem);
        context.subscriptions.push(this.decorationType);

        // Auto-refresh marks when switching files
        vscode.window.onDidChangeActiveTextEditor(() => {
            this.refreshMarks();
        });

        // Auto-refresh marks when document content changes
        vscode.workspace.onDidChangeTextDocument(() => {
            // Debounce to avoid too frequent updates
            clearTimeout(this.refreshInterval);
            this.refreshInterval = setTimeout(() => {
                this.refreshMarks();
            }, 1000);
        });

        // Auto-refresh marks every 2 seconds to catch Neovim mark changes
        this.refreshInterval = setInterval(() => {
            this.refreshMarks();
        }, 2000);

        // Initial connection test and refresh
        this.refreshMarks();
    }

    private log(message: string) {
        this.outputChannel.appendLine(`[${new Date().toISOString()}] ${message}`);
        console.log(`[Neovim Marks] ${message}`);
    }

    private getMarkType(key: string): 'local' | 'global' | 'special' {
        if (/[a-z]/.test(key)) return 'local';
        if (/[A-Z0-9]/.test(key)) return 'global';
        return 'special';
    }

    private getMarkIcon(type: 'local' | 'global' | 'special'): string {
        switch (type) {
            case 'local': return '🔖';
            case 'global': return '🌐';
            case 'special': return '⭐';
        }
    }

    private async getMarksFromNeovim(): Promise<NeovimMark[]> {
        try {
            this.log('No API exports found');
            return this.getManualMarks();
        } catch (error) {
            this.log(`Error accessing Neovim: ${error}`);
            return this.getManualMarks();
        }
    }

    async refreshMarks() {
        try {
            this.log('Starting mark refresh...');
            const marks = await this.getMarksFromNeovim();
            this.log(`Retrieved ${marks.length} marks total`);

            // Log marks for debugging
            marks.forEach(mark => {
                this.log(`Mark '${mark.key}': ${mark.file}:${mark.line}:${mark.column} - "${mark.text.substring(0, 50)}"`);
            });

            // Update internal marks map
            this.marks.clear();
            marks.forEach(mark => {
                this.marks.set(mark.key, mark);
            });

            // Update decorations
            this.updateDecorations(marks);

            // Update status bar
            this.statusBarItem.text = `$(bookmark) ${marks.length}`;
            this.log(`Mark refresh completed. ${marks.length} marks available.`);

        } catch (error) {
            this.log(`Error refreshing marks: ${error}`);
            this.statusBarItem.text = '$(bookmark) Error';
        }
    }

    private updateDecorations(marks: NeovimMark[]) {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;

        // Clear previous decorations
        this.markDecorationTypes.forEach((decorationType, key) => {
            editor.setDecorations(decorationType, []);
            decorationType.dispose();
        });
        this.markDecorationTypes.clear();

        // Group marks by their key for decoration
        const marksByKey = new Map<string, NeovimMark[]>();

        marks.forEach(mark => {
            if (mark.file === editor.document.fileName) {
                if (!marksByKey.has(mark.key)) {
                    marksByKey.set(mark.key, []);
                }
                marksByKey.get(mark.key)!.push(mark);
            }
        });

        // Create decorations for each mark type
        marksByKey.forEach((marksForKey, markKey) => {
            const mark = marksForKey[0]; // Use first mark for decoration type
            const decorationType = this.createMarkDecoration(markKey, mark.type);
            this.markDecorationTypes.set(markKey, decorationType);

            const decorations: vscode.DecorationOptions[] = marksForKey.map(m => {
                const line = Math.max(0, m.line - 1);
                const range = new vscode.Range(line, 0, line, 0);

                return {
                    range,
                    hoverMessage: `Mark '${m.key}' (${m.type}): ${m.text}`,
                };
            });

            editor.setDecorations(decorationType, decorations);
        });
    }

    private getMarkColor(type: 'local' | 'global' | 'special'): string {
        switch (type) {
            case 'local': return '#007ACC';    // Blue
            case 'global': return '#28A745';   // Green
            case 'special': return '#FFC107';  // Yellow
        }
    }

    private createMarkDecoration(markKey: string, markType: 'local' | 'global' | 'special'): vscode.TextEditorDecorationType {
        const color = this.getMarkColor(markType);

        return vscode.window.createTextEditorDecorationType({
            overviewRulerColor: color,
            overviewRulerLane: vscode.OverviewRulerLane.Left,
            gutterIconPath: this.createMarkIcon(markKey, color),
            gutterIconSize: 'contain',
        });
    }

    private createMarkIcon(markKey: string, color: string): vscode.Uri {
        // Create a simple SVG icon for the mark
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="${color}" stroke="#fff" stroke-width="1"/>
            <text x="8" y="11" font-family="monospace" font-size="10" font-weight="bold" text-anchor="middle" fill="white">${markKey}</text>
        </svg>`;

        const buffer = Buffer.from(svg);
        const uri = vscode.Uri.parse(`data:image/svg+xml;base64,${buffer.toString('base64')}`);
        return uri;
    }

    async showMarks() {
        const marks = Array.from(this.marks.values());

        if (marks.length === 0) {
            await this.refreshMarks();
            const refreshedMarks = Array.from(this.marks.values());

            if (refreshedMarks.length === 0) {
                vscode.window.showInformationMessage(
                    'No marks found. Set some marks in Neovim using "ma", "mb", etc., then refresh.',
                    'Refresh'
                ).then(selection => {
                    if (selection === 'Refresh') {
                        this.refreshMarks();
                    }
                });
                return;
            }
        }

        const config = vscode.workspace.getConfiguration('neovim-marks');
        const maxTextLength = config.get<number>('maxTextLength', 80);

        const items: MarkQuickPickItem[] = [];

        // Group marks by type
        const groupedMarks = {
            local: marks.filter(m => m.type === 'local').sort((a, b) => a.key.localeCompare(b.key)),
            global: marks.filter(m => m.type === 'global').sort((a, b) => a.key.localeCompare(b.key)),
            special: marks.filter(m => m.type === 'special').sort((a, b) => a.key.localeCompare(b.key))
        };

        // Add marks with separators
        for (const [groupName, groupMarks] of Object.entries(groupedMarks)) {
            if (groupMarks.length > 0) {
                const groupTitle = groupName.charAt(0).toUpperCase() + groupName.slice(1);
                items.push({
                    label: `${groupTitle} Marks`,
                    kind: vscode.QuickPickItemKind.Separator,
                    mark: {} as NeovimMark
                });

                groupMarks.forEach(mark => {
                    const fileName = path.basename(mark.file);
                    const relativePath = vscode.workspace.asRelativePath(mark.file);
                    const previewText = mark.text.length > maxTextLength
                        ? mark.text.slice(0, maxTextLength - 3) + '...'
                        : mark.text;

                    const icon = this.getMarkIcon(mark.type);

                    items.push({
                        label: `${icon} ${mark.key}`,
                        description: `${relativePath}:${mark.line}:${mark.column}`,
                        detail: previewText,
                        mark
                    });
                });
            }
        }

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: `Select a mark to jump to (${marks.length} marks found)`,
            matchOnDescription: true,
            matchOnDetail: true,
            ignoreFocusOut: false
        });

        if (selected && selected.mark.key) {
            await this.goToMark(selected.mark);
        }
    }

    async goToMark(mark: NeovimMark) {
        try {
            this.log(`Jumping to mark '${mark.key}' at ${mark.file}:${mark.line}:${mark.column}`);
            const uri = vscode.Uri.file(mark.file);
            const document = await vscode.workspace.openTextDocument(uri);
            const editor = await vscode.window.showTextDocument(document);

            // Jump to the position
            const position = new vscode.Position(Math.max(0, mark.line - 1), Math.max(0, mark.column));
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);

            vscode.window.showInformationMessage(`Jumped to mark '${mark.key}' at line ${mark.line}`);

        } catch (error) {
            this.log(`Error jumping to mark: ${error}`);
            vscode.window.showErrorMessage(`Cannot jump to mark '${mark.key}': ${error}`);
        }
    }

    private loadManualMarks() {
        const savedMarks = this.context.globalState.get<{ [key: string]: NeovimMark }>('manualMarks', {});
        this.manualMarks.clear();
        Object.entries(savedMarks).forEach(([key, mark]) => {
            this.manualMarks.set(key, mark);
        });
        this.log(`Loaded ${this.manualMarks.size} manual marks from storage`);
    }

    private async saveManualMarks() {
        const marksObj: { [key: string]: NeovimMark } = {};
        this.manualMarks.forEach((mark, key) => {
            marksObj[key] = mark;
        });
        await this.context.globalState.update('manualMarks', marksObj);
        this.log(`Saved ${this.manualMarks.size} manual marks to storage`);
    }

    private getManualMarks(): NeovimMark[] {
        this.log(`Getting ${this.manualMarks.size} manual marks`);
        return Array.from(this.manualMarks.values());
    }

    public getMarkKeys(): string[] {
        return Array.from(this.marks.keys());
    }

    public getAllMarks(): NeovimMark[] {
        return Array.from(this.marks.values());
    }

    async setManualMark(key: string) {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage('No active editor to set mark');
            return;
        }

        const position = editor.selection.active;
        const line = editor.document.lineAt(position.line);

        // Always store locally as backup
        const mark: NeovimMark = {
            key,
            line: position.line + 1, // Convert to 1-based
            column: position.character,
            file: editor.document.fileName,
            text: line.text.trim(),
            type: this.getMarkType(key)
        };

        this.manualMarks.set(key, mark);
        await this.saveManualMarks();

        // Wait a bit then refresh to get updated marks from Neovim
        setTimeout(async () => {
            await this.refreshMarks();
        }, 200);
    }

    async deleteManualMark(key: string) {
        if (this.manualMarks.has(key)) {
            this.manualMarks.delete(key);
            await this.saveManualMarks();
            await this.refreshMarks();
            vscode.window.showInformationMessage(`Deleted mark '${key}'`);
            this.log(`Deleted manual mark '${key}'`);
        } else {
            vscode.window.showWarningMessage(`Mark '${key}' not found`);
        }
    }

    dispose() {
        // Clear refresh interval
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
        }

        // Dispose all mark decoration types
        this.markDecorationTypes.forEach(decorationType => {
            decorationType.dispose();
        });
        this.markDecorationTypes.clear();

        this.statusBarItem.dispose();
        this.outputChannel.dispose();
        this.decorationType.dispose();
    }
}

export async function activate(context: vscode.ExtensionContext) {
    console.log('Neovim Marks Viewer extension is now active!');

    const marksViewer = new NeovimMarksViewer(context);

    // Command: Show all marks
    const showMarksCommand = vscode.commands.registerCommand('neovim-marks.showMarks', async () => {
        await marksViewer.showMarks();
    });

    // Command: Refresh marks
    const refreshCommand = vscode.commands.registerCommand('neovim-marks.refreshMarks', async () => {
        await marksViewer.refreshMarks();
        vscode.window.showInformationMessage('Marks refreshed');
    });

    // Command: Set manual mark
    const setMarkCommand = vscode.commands.registerCommand('neovim-marks.setMark', async () => {
        const key = await vscode.window.showInputBox({
            prompt: 'Enter mark key (a-z, A-Z, 0-9)',
            placeHolder: 'a',
            validateInput: (value) => {
                if (!value) return 'Please enter a mark key';
                if (!/^[a-zA-Z0-9]$/.test(value)) return 'Mark key must be a single letter or number';
                return null;
            }
        });

        if (key) {
            await marksViewer.setManualMark(key);
        }
    });

    // Command: Delete manual mark
    const deleteMarkCommand = vscode.commands.registerCommand('neovim-marks.deleteMark', async () => {
        const marks = marksViewer.getMarkKeys();
        if (marks.length === 0) {
            vscode.window.showInformationMessage('No marks to delete');
            return;
        }

        const key = await vscode.window.showQuickPick(marks, {
            placeHolder: 'Select mark to delete'
        });

        if (key) {
            await marksViewer.deleteManualMark(key);
        }
    });

    // Command: Jump to mark (like 'a, 'b in Neovim)
    const jumpToMarkCommand = vscode.commands.registerCommand('neovim-marks.jumpToMark', async () => {
        const marks = marksViewer.getAllMarks();
        if (marks.length === 0) {
            vscode.window.showInformationMessage('No marks available');
            return;
        }

        const items = marks.map(mark => ({
            label: `'${mark.key}`,
            description: `${vscode.workspace.asRelativePath(mark.file)}:${mark.line}`,
            detail: mark.text,
            mark
        }));

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select mark to jump to (like \'a, \'b in Neovim)'
        });

        if (selected) {
            await marksViewer.goToMark(selected.mark);
        }
    });

    context.subscriptions.push(
        showMarksCommand,
        refreshCommand,
        setMarkCommand,
        deleteMarkCommand,
        jumpToMarkCommand,
        marksViewer
    );
}
