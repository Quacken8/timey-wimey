# Timey Wimey Time Tracker

Timey Wimey is a free and automatic time tracker extension for VSCode. It requires no account, no sign-up, not even connection to the internet. It automatically keeps track of time spent coding per project and stores the data locally.

## Features

- Tracks your working time per workspace, per file, and even per commit.
- Needs no activation, it automatically tracks what time you spend writing code and what time you spend just with the window focused.
- Shows the tracking data in a handy webview UI.
- Uses the SQLite bundled with VS Code, storing everything in a single local file.

## Usage

- The extension tracks time automatically by checking what you are working in periodical intervals
- During the interval you are considered working if the Vscode window was focused and considered writing if you have written or deleted any text
- A timer on the right side of the status bar shows how much time you have spent working today.
- The timer updates every minute, however if the checking interval is longer than that new data won't show until the interval ends
- Clicking on the timer opens up an interactive UI with a graph and a bunch of filtering options
- Timey also supports manual entries which may come in handy for situations where work related to a workspace or a file doesn't neccesiraly also mean your Vscode was in focus

## Configuration

You can customize the behavior of Timey Wimey in your settings:

- `timeyWimey.writeInterval`: How often to write to the database in minutes (default: 5). Shorter time means more accurate data but bigger database

The database is a SQLite file in the extension's global storage folder with this schema:

  | Column name | type | flag |
  |-------------|------|------|
  | 'id' | integer |PRIMARY KEY AUTOINCREMENT NOT NULL |
  | 'date' | integer |NOT NULL |
  | 'interval_minutes' | real |NOT NULL |
  | 'working'| integer | NOT NULL |
  | 'window_focused'| integer | NOT NULL |
  | 'workspace'| text| |
  | 'current_file' | text| |
  | 'last_commit_hash'| text| |
  | 'branch'| text| |

Every saved row records the checked out branch of the workspace it belongs to (detached checkouts store the short commit hash instead); rows from before the branch column existed, or from non-git workspaces, have no branch. The statistics view groups tracked time by branch, and separately by the next commit authored by you after the HEAD recorded for each row, so a feature or fix shows up under its eventual commit even while it is still uncommitted. Rows with no recorded commit hash, and rows whose recorded commit can no longer be found in the repository history, are listed under `uncommitted or unknown`.
