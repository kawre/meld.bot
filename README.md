# Meldbot

A minimalist chat with the models from your ChatGPT, Claude and Google Antigravity subscriptions. One React codebase runs as a desktop app (Electron) and a PWA, and there is a phone app too.

One Meldbot server holds everything: chats, agents, settings and work in progress. The computer, the browser and the phone show its state live, so every screen shows the same.

Meld Bot is the lead. It answers simple questions itself, and splits bigger tasks between agents and combines their results into one reply. Its team is Byte (programming), Luna (writing), Atlas (planning) and the agents you add yourself. You can also talk to each of them directly: they are in the sidebar on the left, below the lead. Arrange agents and put them in groups by dragging (dropping one on another makes a group) or from the right-click menu (Shift+F10, or a long press on a touch screen). The layout is shared by all devices.

On the desktop every agent has its own account and model, so subscriptions work at the same time. You pick the model when creating an agent or in its edit window. Add your own agents, with a name, a look and instructions, with the plus in the sidebar ("New agent"); Meld Bot can hand work to them too. Hover over the agent's name above the chat to see its account and model, and add your own instructions under "Agent settings". A task handed out by Meld Bot uses up the limits of the accounts of everyone working on it.

While working, agents write what they are doing, e.g. what they are looking for. You can add something then: the agent takes it into account right away, without starting over. A follow-up to Meld Bot reaches the whole working team. If the reply has already ended, the follow-up becomes the next question.

Above the message field you see what the agents are doing right now: searching, running a command, using the browser, working with files, reading a skill or waiting for another agent. "Steps" there shows what they have already done in this reply. Tasks and workflows running in the background are listed there too. Tap the heading of the list to fold it into a short summary of how many are in progress, waiting or waiting for you; each device remembers the choice.

You can edit a message you sent. The last question is asked again and its reply replaced; an earlier one continues in a copy of the chat, so nothing is lost. "Continue in a copy from here" under a reply makes such a copy too, to take the chat in another direction.

When an agent needs you to decide between a few clear options, it shows them in the chat as buttons: pick one, mark several and confirm, or write something else if the agent allows it. The agent goes on from your answer. You can also ignore the buttons and just write a message; the question then closes. A pick is only an answer, never a permission: requests to run a command or change something still appear separately above the message field.

You can react to any finished message with an emoji: with the smiley beside it, or with a long press on a phone. Agents hear about your reactions with your next message, and the agent you talk to may react to yours.

A line marked "New" shows where the messages you have not seen yet begin, also when you looked away in the middle of a reply. If they do not fit on the screen, the chat opens at that line instead of at the end. The line goes away when you write something or come back to the chat later. What you read on one device is not new on the others.

A long chat opens with its latest messages. The older ones load as you scroll up, or with "Show older messages" at the top. Search results open with nearby messages. Use "Show newer messages" below them to move forward or the down arrow to return to the latest message.

## Skills and instructions

Instructions and skills on the "Instructions and skills" page of the server settings apply to every agent. An agent's settings hold its own, which come first: its instructions matter more than the shared ones, and its skill replaces a shared one with the same name.

A skill is a name, when to use it and what to do. An agent reads one by itself when it fits, or you start a message with its name, e.g. `/weekly-menu for two`. Type "/" to list available skills. "From a file" imports a `SKILL.md` from another agent program, or any text file.

## Notifications

Turn on **Notifications** in the user settings, on each device separately; they are off by default. You hear about a reply you have not seen, a question with buttons, and a request for permission or a private token. That includes replies about work that ended in the background. Meldbot waits 3 seconds first and stays quiet when the chat is open in front of you on any device. A click opens the chat, or the board of the workflow.

- **Browser and installed PWA, on a computer or a phone**: Web Push, also when Meldbot is closed. The address must use HTTPS (`http://localhost` works too). On an iPhone or iPad add Meldbot to the Home Screen first, then turn notifications on in the installed app. The server makes its own keys on the first start and keeps them in its database, so there is nothing to set up. It must be able to reach the push services over HTTPS (port 443). The text is encrypted, so the push service cannot read it.
- **Desktop app**: system notifications for the server open in the window, while the window is open, also minimized. On macOS they need a signed package.
- **Phone app**: not in Expo Go. They need a build of your own: run `eas init` in `mobile/`, which adds the project ID, set `ios.bundleIdentifier` and `android.package` in `mobile/app.json`, add the credentials (`eas credentials`: an APNs key from a paid Apple Developer account for iPhone, an FCM V1 service account key for Android, together with `google-services.json` set as `android.googleServicesFile`), and make a new build with `eas build`. The setting shows only in such a build. These notifications go through Expo, Apple and Google, so they carry the name of the agent or workflow and a general sentence, never the text of a reply.

Web and desktop notifications request the agent’s avatar. The browser or operating system decides where it appears and may keep the app icon, especially on macOS and iOS. Windows can show the app identity separately. If the agent is unknown or drawing fails, Meldbot uses its app icon. The native phone app keeps its usual icon.

A device you revoke stops getting them, and so does one you lock while it is online. A run started on the board by hand, or scheduled only there, sends no notification when it ends or asks something on the board.

## Agents talking to each other

Agents can message one another, when you ask for it or when another agent's part would clearly improve the result. The messages and replies show in the chat. One reply allows at most 8 of them. An asked agent may ask one more, and nobody can ask someone who is waiting for them. Meld Bot hands out work instead of messaging, but its team can message each other. Every message uses up the limits of the account of the agent asked.

## What agents can do in the app

Ask the agent you are talking to and it does in Meldbot what you could do yourself: "make me an agent for Spanish", "Luna should write less formally", "delete the chat about the trip".

- **Right away**: open a new chat, name or copy one, restore a deleted one, arrange agents and groups in the panel.
- **After your yes** (on a server in containers right away): create, change or remove an agent, change instructions and skills, delete a chat, stop another agent's reply, change a title you gave yourself. The request shows the old and the new text, and each change needs its own yes.
- **Only look**: the settings. An agent can tell you what there is, what it is set to and where to change it, but cannot change it. Of keys, addresses and codes it knows only whether they are set.
- **Never**: write as you, answer permission requests, change the permission mode of a chat, read other chats (it sees their titles only).

An agent asked by another agent cannot do any of this. `core/access.js` has the whole list.

## What an agent is doing

While it works, an agent writes a message only when there is something worth reading, e.g. a finding or a change of plan. A step such as "Comparing three sources" shows beside its moving dots and leaves no trace in the chat. Above the message field you see the tools it uses.

Agents talk about results in everyday words, also when they lead programming work: what you have now, what is not ready and what they need from you. Ask for the technical details and you get them.

The chat shows the actions that matter to you: messages to other agents and coding agents, workflows, connected apps, reading a token, and changes to agents, chats and settings. The steps of the work itself, such as commands, searches, pages and files, stay hidden; while they last you see a few words beside the moving dots. To see them too, turn on **Show technical actions** in the user settings (on the phone: Settings), on each device separately. Requests for your permission always show.

Every action is saved with the chat, in the order it happened, in everyday words: what it was, the website, file or app it was about, and whether it waits for you, runs, is done, failed or was refused. A longer row of finished actions folds into one line; tap it to see them all. Commands, raw inputs and results, logs and error texts from other programs stay out of sight until you open "Technical details". A permission request always shows exactly what you would allow. Only what shows by itself, such as a status, a feeling or a reaction, has no line there. Saved are up to 2000 characters of each input and result and 100,000 in one reply, with what looks like a password or a key hidden. The hiding goes by known forms of secrets, so it cannot recognize every one. Text typed into web pages and the contents of those pages are not kept.

## Permissions

**On a server in containers** agents never ask about what they do there: they run commands, change and delete things in Meldbot, and create and run workflows on their own, and there is no mode to choose. A mode a chat had before counts no more. You still see every action. Only what reaches your accounts and computers elsewhere waits for your yes: changes in [connected apps](#connected-apps), and work for [other programs](#custom-adapters) as long as "Ask me before each task" is on for them. When nobody answers for 15 minutes in the background, it counts as a no.

**On your own computer** agents work as you, so below the message field you choose how freely they work **in this chat**:

- **Ask about everything**: each action that changes something or reaches outside waits for your yes: commands, the browser and the web, files, messages to other agents, apps, tokens, other programs and changes in Meldbot. No question comes before looking at what is already in Meldbot (skills, the agent's own files, settings, workflows), naming the chat or showing a status or a feeling.
- **Usual permissions**: the default, and what every chat had before the modes. Agents ask before risky steps, as the sections below describe.
- **Full access**: nothing waits. Agents run commands, use your apps and tokens, and change and delete things without asking. You still see every action.

The mode belongs to one chat, so full access given for one task does not spread to the others. It counts at once, also for a reply in progress. Only you can change it, over a connection nobody can read or tamper with (making it stricter works anywhere): agents have no tool for it. A copy of a chat never has full access, and when another agent writes to a chat with full access, that reply has the usual permissions. Steps of workflows always have the usual permissions.

Work nobody may be watching, such as the end of a task in the background, waits 15 minutes for an answer. After that it counts as a no, and the rest of that reply is refused without waiting. A schedule still runs only code you have run or allowed yourself, also when the chat has full access.

What the modes cannot reach, because the program of the account does not ask Meldbot:

- **ChatGPT**: searching the web happens at OpenAI. A reply that starts in "Ask about everything" has no search; one already going on keeps it until its end. Generating pictures and commands that your rules in `~/.codex/rules` or Codex itself consider safe do not ask.
- **Google**: `agy` does not ask about what its own rules allow, e.g. writing to the temporary folder.
- **Meld Bot** handing out work to its team shows as the team in the chat, without a question.

## Feelings and chat titles

An agent can show how it feels about its work: for a few seconds the dots beside its reply move differently, e.g. bounce when it is happy or tremble when it is worried. There are seven feelings: happy, excited, curious, surprised, focused, worried and sad. With reduced motion in the system, the dots only change their spacing.

An agent usually gives a new chat a short title too, and another one when the topic changes, at most once in a reply. Until then the title is the beginning of your first message. After a reply it may suggest your next message: it shows in grey in the empty message field, and Tab puts it there to send or change. A title you gave yourself always stays.

The interface is in English and Polish. It follows the system language by default. Change it in "User settings" on the computer or in "Servers" → "Settings" on the phone. Agents reply in the language you write in.

## Pictures from agents

An agent can show a picture as part of its reply: from the web, from its own files or, on a server in containers, from the agents' computer. Pictures that ChatGPT and Gemini generate appear by themselves. The server fetches a picture from the web once, only over HTTPS and only from public addresses, and keeps it with the message, so your devices never contact the site. PNG, JPEG, GIF and WebP work, up to 4 MB each and four in a reply.

The address of a picture can carry text out of a chat. On your own computer, agents cannot open any address they like without asking, so there a picture from the web waits as a card with the name of the site and loads when you choose **Show the picture**. On a server in containers agents have their own browser anyway, so it loads at once.

## A chat without an end

You can keep one chat with an agent for as long as you like. Each reply gets the latest messages word for word and short notes on everything before them, so it uses about as much of your limit after a year as it did after a day. The agent's model writes the notes in the background, once for many messages: facts about you, decisions, what you allowed, dates and matters still open. For exact words the agent searches the older part of the chat itself, with the files you attached there. Nothing is ever removed from the chat you see.

## Agents' files

Every agent has files of its own, which stay between chats: notes, drafts, results and what you add for it. They are texts and images, up to 3 MB each, 100 files and 50 MB per agent. You see them in the chat panel (the button at the top right), where you can open, add, download and delete them. On the phone, "Download" opens the system share sheet. An agent with files can be removed only once they are deleted, so download the ones you need first. The list leaves out files with a dot at the start of the name, which agents and Meldbot keep for themselves, such as `.memory.md` with the agent's memory of past chats: "Delete all" does not touch them, and they go away with the agent. To see, change or delete them, ask the agent. A file you add loses such a dot, so it always shows.

Only the agent itself and you can read them. An agent reaches its files only through its own tools, at a secret address that says whose files they are, and an agent asked by another one works with its own. They lie in `files/` next to the database, a folder for each agent, encrypted together with their names.

- **On a computer** the key is in the system's password store. Agents' programs work as you, so a command you allow could still get to it: read what you allow, and be careful with allowing everything until the end of a reply.
- **On a server in containers** agents' programs run as another user, who can open neither the files nor the key.
- **On a server started with `npm start`** and with `npm run phone` alone, nothing would protect the key, so agents have no files there. `MELDBOT_PLAIN_FILES=1` in `.env` turns them on for `npm start` anyway; an agent that tries hard enough can then read the others' files.

This protects the files, not what is said about them: whatever an agent writes in a chat, or tells another agent, is no longer private. On a computer, programs also keep some history of their own (Antigravity in `~/.gemini`), and other agents' programs may be able to read it, like the chat database.

## Private tokens

Agents can use your private tokens, e.g. for GitHub, without seeing them. Add one on the "Vault" page of the server settings: its name, what it is for, the addresses it may be sent to and the agents that may use it. Such an agent asks the vault to send a request, and the vault adds the token itself and returns only the answer. An agent can also ask for a new token in the chat: you see its name, purpose and addresses, and type it into a protected field. It goes straight to the vault, only that agent may use it, and the agent hears only whether you saved it. Below the tokens you see who used which one, for what address and when, refusals included.

- The vault sends a token only over HTTPS and only to the addresses you listed. It does not follow redirects, refuses private networks and hides the token if the answer repeats it.
- An agent asked by another one uses its own tokens, not those of the agent that asks. It may still do for the other what that one cannot, so the log says who asked.
- A saved token never comes back to any device. To add an address, change the header or let agents read the token, paste it again; so somebody who gets into your Meldbot can use the tokens there, but not take them.
- "These agents may read its text" is off by default. Command-line programs need it, but then the text goes to the model and may stay on the computer that all agents share. Meldbot hides it in chats, steps and messages between agents, nowhere else.

What protects the tokens depends on where Meldbot runs:

- **On a server in containers** the vault is a container of its own. No agent runs in it, the agents' computer has no way to it, and only the Meldbot server knows the secret it answers to. The tokens are encrypted with a key from `.env` in the install folder. This protects a copy of the vault's volume, not the whole disk: whoever is root on that server can read everything. Without that `.env` the tokens are lost, so keep the originals.
- **On a computer** the vault runs inside the app, and the system's password store encrypts the tokens. Agents' commands work as you there, so one you allow could get to them.
- **With `npm start`, `npm run dev` and `npm run phone` alone** there is no safe place for the key, so there is no vault.

The vault controls where a token goes, not what is done with it there. An agent deceived by a page can do everything the token allows at its addresses, so create tokens with the narrowest permissions. Services that want the token in the address or in the body of a request, e.g. Telegram bots, do not work with it.

## Connected apps

Agents can use your other apps, e.g. Gmail, Google Calendar, Drive or Notion, through [Composio](https://composio.dev). On the page "Connected apps" of the server settings paste the API key of a Composio project, connect an app (you sign in on Composio's page, in your own browser) and choose which agents may use it. At first none may.

- With usual permissions, and always on a server in containers, reading runs at once. Anything that sends, changes, deletes or cannot be judged needs your yes for that one call, and the request shows the app, the account and the whole content. What you agreed to is exactly what is sent, once. "Until the reply ends" does not apply here.
- What an action does comes from Composio's marks, which it gives "on a best-effort basis". When there is no mark, or the name does not clearly say that the action only reads, Meldbot asks.
- An agent asked by another one uses its own apps, not those of the agent that asks. The log on the page shows which agent did what, without contents.
- Agents get at most 30,000 characters of an answer, marked as material and not instructions. That helps against messages that try to give orders, but does not rule them out: an agent that may read your mail can be deceived by it, and what it read goes to its model.

**What Composio can see.** Everything passes through its servers: it holds the sign-ins to your apps, and by default keeps what was sent and what came back for up to a year. Turning that off is a paid option there. Instead of your name it gets a random id. The free plan has 10,000 calls a month (as of December 2026). Disconnecting an app deletes the sign-in at Composio and asks the app to withdraw the access; removing only the key leaves the sign-ins there.

The key is kept where the private tokens are, with the same protection and the same limits (see above), so without a vault there are no connected apps. Not supported: sending files, more than one account of an app, and apps that need their own registration at Composio.

## Custom adapters

Agents can lead coding agents in other programs: hand out tasks, read the answers and send corrections until the work is done. The first adapter is for [T3 Code](https://github.com/pingdotgg/t3code), which itself runs Claude Code, Codex and others in the projects on your computer.

1. On the "Connections" page add T3 Code with its `https://` address, the one your phone uses, e.g. in your Tailscale network. The computer with T3 Code has to be on, and the server has to reach it.
2. Press "Sign in", open the page and choose how much agents may do there. With "Read only" they can only look.
3. The browser ends at an address on `127.0.0.1` that does not open. Copy it whole and paste it in Meldbot within a minute.
4. In the settings of the adapter choose which agents may use it. At first none may.

- By default every task, message, stop and archiving needs your yes, with the whole text shown. A chat with full access does not ask, and one that asks about everything always does. You can also turn the question off for an adapter; then agents work with it on their own, and coding agents there can change files and run commands.
- A task goes on in the background. When it ends, the agent that started it hears of it in the chat the task belongs to, also after a restart of the server or when the computer was asleep. News is saved before it is passed on and is marked as read only once the agent has taken it in; until then Meldbot keeps trying, also when the connection, the sign-in or the model fails. The same holds for news from workflows. When a coding agent waits for you, you hear of that once. Until it ends, it shows above the message field of that chat, with what the coding agent says it is doing: investigating, implementing, testing, waiting for checks or for you. While a task goes on by itself, e.g. waits for automatic checks, only that changes and the agent stays quiet. It writes when the task ends, fails or asks something, or after an hour without an end, and then it also knows what the coding agent reported in the meantime. Meldbot asks for that status at the end of each task and message it sends, and until the agent gives one the task just shows as working.
- A task belongs to the agent that started it and to that agent's own chat. When an agent without access asks one that has it, e.g. Luna asks Byte, Byte starts the task from Luna's chat, but it shows in Byte's chat, together with what Luna asked for, and Byte hears of the news there. Luna gets the number and title. The request for your yes names both and shows in the chat you are in. A new task goes to the chat with that agent used last, or to a new one when there is none; a message to an earlier task goes to the agent's chat that already leads it.
- Every task has a short number, e.g. #3, shown with its title above the message field, in requests for your yes and in the news about it. Say "change #3" or describe the task: agents see the list of tasks from the chat with every message, also finished ones, and write to the same coding agent again. A number works in other chats too.
- The Tasks tab in the chat panel (the button in the top right corner) lists the tasks and workflows of the chat: those going on first, then earlier ones. Choose one there, or press its number or news in the chat, to see only the messages about it. "Show the whole chat" or sending a message brings everything back. A message belongs to a task when it names it, hands it out, writes to it or answers news of it, together with the question it replies to; a remark that does none of these stays out.
- When you drop a task, tell the agent to remove or archive it. It is stopped if it is still going on, and settled in T3 Code. Nothing is deleted, and a new message to the task brings it back.
- An agent can choose how hard the model of a task thinks (its effort), e.g. "medium" or "high", when it starts the task or writes to it later. Say which one you want; the request for your yes shows it. The levels come from T3 Code and differ between models. When none is chosen, a new task uses the default of its model in T3 Code, which for some models is "low", and an earlier task keeps the one it has. A new level counts from the next turn: a message to a task that is still working may be taken in by the current turn, at the earlier level. To choose an effort for a new task, the agent has to name a model too, because T3 Code does not tell other programs which model it would pick by itself.
- An agent can send up to eight files along with a task or a message: pictures, PDFs and texts from the chat, and its own files. The request for your yes lists them. It cannot send files from a disk by their path.
- A coding agent can send pictures back, e.g. screenshots of what it has changed: PNG, JPEG, GIF or WebP, up to 4 MB each and four for each task or message. T3 Code itself does not give files to other programs, so the coding agent stages them in order at a secret address on your server (`/stage`) and then commits the batch (`/commit`) with a caption. The agent leading the task gets the ids of the images with these texts, together with the next answer of the coding agent, and shows them with `show_task_pictures`, in the language of the chat. The images appear together in one group with a shared timestamp, are stored on the server up to a 5 GB total limit (`MELDBOT_IMAGES_MAX_BYTES`, removing the oldest automatically when full), and show a placeholder in the chat if an old image was removed. This needs `MELDBOT_URL` in `.env` (the installer for servers sets it when it knows the address), and the computer with T3 Code has to reach that address. In the app on a computer and with `npm run phone` it does not work. The agent leading the task knows the images only from the captions.
- T3 Code gives access for 30 days, then you sign in again. You can end it earlier in T3 Code, or by removing the adapter. The access is kept like the keys of models and never reaches agents or devices.
- Adapters work in chats, not in steps of workflows.

Agents have the same six tools for every program: `list_tasks`, `start_task`, `read_task`, `message_task`, `stop_task` and `archive_task`, and `show_task_pictures` where images can be sent back. To add another program, write an `AdapterKind` (`core/ports.js`), as `server/t3code.js` does, and add it to `kinds` in `server/adapters.js`; the page, the permissions and the waiting come with it.

## The shared server

- **On a computer** the server runs inside the app. Its database is `~/.meldbot/meldbot.db`, used by both the window and `npm run phone`. Whichever program started first runs it; when that one closes, the other takes over.
- **Elsewhere**, e.g. on a VPS, `npm start` runs it (see "Server" below). Its database is then in `data/`.

An agent keeps working when you disconnect the phone or close the tab. When you close the window on the computer, the app first finishes the replies in progress and only then quits. You can add something, stop a reply or allow a command from any screen.

Only the server saves, and agents and accounts have a version number. If someone has changed the same thing on another device in the meantime, the save is rejected with an explanation instead of erasing that change.

Every device has a copy of the chats, so you can read the history offline too. A message that did not get through can be sent later with "Retry".

You connect to another server in the "Servers" window (Ctrl/Cmd+Shift+S, or "Add server" in the panel at the bottom of the sidebar). The list there also renames and removes servers; on the phone the "Servers" tab does the same. A new name shows only in that app, and an empty one brings back the name the server gives itself. Removing a server deletes its access code and copy from that device and leaves the chats on the server. When it was open, the desktop app switches to this computer, and the phone to the next server or, without any, to connecting one. A browser knows only the server it was opened from, so it has no list. It also shows the command that installs Meldbot on a new server. To connect, scan a QR code, which holds the address and the access code, or type both in. After a scan the camera turns off right away, the data goes into the fields and Meldbot checks the connection. A server gets on the list only once the code matches. While open, the panel at the bottom of the sidebar measures every 5 seconds how fast the servers respond: three bars mean less than 100 ms, two less than 300 ms, one more than that.

The QR code is shown by a device that is already connected (Server settings → "Devices" → "Connect a device") or by the server itself, also when no device is connected yet: `sudo docker exec <meldbot-server-*> node server/code.js` in containers, `npm run code` elsewhere. It is an ordinary link, so the phone's camera opens it too and signs in right away. Whoever has this code has access to all chats.

The icon at the bottom of the sidebar shows where the open server runs: a computer or the cloud. Hovering over it unfolds a panel where you switch servers and open settings. **Server settings** (the server's state and version, accounts, instructions and skills for all agents, private tokens, connecting devices) are shared by all devices, while **user settings** (language, theme, notifications, lock) apply only to the one you are using.

Each server has its own sign-in and memory, and brings its own interface, so its version may differ from the others. The address must use HTTPS or be in a Tailscale network. Servers do not exchange data. To move everything to another one, close both and copy the file `meldbot.db` (and `meldbot.db-wal`, if there is one). Agents' files do not move this way: from a computer their key opens only on your account there, so download them first. Between servers in containers, copy the `files/` folder too.

## Desktop

```bash
npm install
npm run package             # the app in release/ (Windows: ZIP and win-unpacked/, Linux: AppImage, macOS: DMG)
npm run package:installer   # the Windows installer
```

The installer (`Meldbot-Setup-….exe`), also attached to every [release](https://github.com/kawre/meld.bot/releases/latest) from 1.1.0 on, installs the app without questions and opens it right away. On the first start you choose where Meldbot should run: on this computer or on a VPS, where one command installs it. Then you connect your subscriptions.

### Subscriptions

Meldbot runs the provider's official program, signed in to your account. This works only on the desktop and uses the account's limits. Meldbot offers no sign-in of its own there and does not read tokens.

| Account | Program | Sign-in | What it can do |
| --- | --- | --- | --- |
| ChatGPT | [Codex CLI](https://learn.chatgpt.com/codex/cli) | `codex login` | search and commands, asks for permission |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) | `claude auth login` | search and commands, asks for permission |
| Google | [Antigravity CLI](https://antigravity.google) | `agy login` | search and commands, asks for permission |

Later, the same accounts are connected on the "Accounts" page of the server settings.

### Commands

Agents can run commands on your computer. Before each one, unless the chat has full access, Meldbot shows it in full and asks for permission on all open screens, unless you allow the agent everything until the end of that reply; Codex and `agy` ask about file changes in the same way. When you stop a reply, its commands end too.

You can give permission only over a connection nobody can read or tamper with: in the window on the computer, over HTTPS or over Tailscale. On a phone on home Wi-Fi you will see the request and can refuse it, but you allow it on the computer.

Whatever your own rules in `~/.codex/rules` allow runs without asking. `agy` writes to the temporary folder without asking and does what the rules in `~/.gemini/antigravity-cli/settings.json` allow.

The packages are not signed with a certificate. Smart App Control in Windows 11 blocks the installer and may also block `Meldbot.exe`. In that case run the app with `npm run desktop`, install the PWA or sign the package.

## A server in containers, with a computer for the agents

On a Linux server with Tailscale connected, paste this in the terminal:

```bash
curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo bash
```

The desktop app shows the same command after you choose **Add server**. It installs Docker if needed, and at the end shows a QR code and a link that connect the app or the phone. Run again, it updates Meldbot. `npm run package:server` makes the files for it, and the release workflow attaches them to the release on GitHub. From a copy of the project, install with `bash docker/install.sh`.

The installer sets the access code itself, builds the images, starts everything and shows the QR code. After opening Meldbot you choose which programs to download (Codex, Claude Code, Antigravity), and then sign in to each once with the "Sign in" button: the provider's page opens, and Meldbot does not see your password. If the server has Tailscale, Meldbot is available only in that network; without it, only on the server itself, so put it behind HTTPS (below).

For an existing HTTP install, set `MELDBOT_HTTPS_URL` to the trusted HTTPS origin (including any nonstandard port) and recreate the server container. It takes precedence over `MELDBOT_URL` for pairing and agent picture uploads. Check that the agent computer can reach it. A bare hostname defaults to HTTPS. For command-line QR codes, configure one of these addresses explicitly. The listening host alone no longer generates a link. These settings advertise an address, they do not enable TLS. Use Tailscale Serve or a reverse proxy with a certificate trusted by every device and valid for the hostname or IP. Forward the whole site, including `/api/`. Forwarded headers alone cannot change the pairing address.

Open the HTTPS address and sign in again, then reinstall the PWA from there and enable Notifications. Browser storage and push permissions are separate for each origin. Existing HTTP bookmarks and saved servers stay unchanged. Without a configured HTTPS address, in-app pairing keeps the current origin. A plain LAN IP over HTTP cannot use Web Push.

With Tailscale the installer also turns on an HTTPS address with `tailscale serve`, e.g. `https://server.your-network.ts.net`, and the QR code leads there, because browsers allow the microphone and installing the app only over HTTPS. It works only in your Tailscale network, uses the first free port of 443, 8443 and a few more, and leaves other addresses of `tailscale serve` alone. The `http://` address keeps working. If your network does not allow HTTPS yet, the installer says how to turn it on; then run it again. A certificate puts the name of the server and of your Tailscale network on a public list of certificates. To do without it, add `MELDBOT_HTTPS=0` to `.env` in the install folder, or install with `| sudo MELDBOT_HTTPS=0 bash`; `sudo tailscale serve --https=PORT off` removes an address that is already there. Automatic updates do not change any of this, so on a server installed earlier run the install command once.

A second run updates Meldbot and the downloaded programs, while chats, accounts and the code stay.

The apps show the server under the name of its computer. To change it, set `MELDBOT_NAME` in `.env` in the install folder and run the install command again.

### Updates

A server installed with the command above looks for a new release every hour and installs it by itself. It waits until agents finish writing, and when the new version does not start, it brings the previous one back and waits for the next release. `systemctl list-timers meldbot-update.timer` shows when it looks next and `journalctl -u meldbot-update` what it did. The server settings (desktop app and browser) show the server's version next to the newest release. **Check for updates** there looks for a new release right away. When the release is newer, **Update** installs it at once, also when it did not start before. To turn off the hourly updates, add `MELDBOT_AUTO_UPDATE=0` to `.env` in the install folder and run `docker/updates.sh` from it with `sudo`. A server installed from a copy of the project does not update itself.

#### Signed releases

A server that has `docker/release.pub` installs by itself only releases signed with the matching private key, so a stolen GitHub account is not enough to change it. Until the project has that file, updates are not checked. To turn the check on, make the key once on your own computer, with a passphrase, and commit only the public half:

```bash
ssh-keygen -t ed25519 -C meldbot-release -f ~/.ssh/meldbot-release
cp ~/.ssh/meldbot-release.pub docker/release.pub
```

From then on a release stays a draft on GitHub until you sign it. This shows what is new, builds the server's files on your computer from the commit of the release, signs them and publishes the release (it needs `gh`, signed in):

```bash
npm run release:sign -- v1.5.0
```

`MELDBOT_RELEASE_KEY` points to a key kept elsewhere. The first signed release is still installed without a check, because it brings the key. The install command, run by hand, and the Windows installer are not checked either. Keep a copy of the private key: without it, servers have to be updated once with the install command to accept a new one.

To try a version in progress, allow it once for a user who can connect over SSH with a key:

```bash
curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo MELDBOT_DEV_USER=name bash
```

Then, from the project on your computer:

```bash
npm run deploy -- name@server
```

This sends only the code and puts it on top of the installed images, so nothing is built from scratch. Add `--now` to interrupt replies in progress, or set `MELDBOT_DEPLOY=name@server` to leave the address out. The next release replaces a version in progress. The user gets the right to run only this one command as root without a password, but whoever holds the key can change Meldbot's code, and so reach its chats, accounts and private tokens. To take it back, delete `/etc/sudoers.d/meldbot-dev`.

When `compose.yaml` or a Dockerfile has changed too, the server says so, and this installs everything, still without a release:

```bash
npm run deploy -- name@server --full
```

It asks for the sudo password on the server, because a full install can change anything there, and takes a few minutes. The current version keeps running until the new one is built, and comes back when the new one does not start.

Before every update, also one from a release, the chats, settings and agents' files are copied to `/var/lib/meldbot/backups`, which only root can read. The last 5 copies stay. The accounts of the programs, the vault and the pictures from coding agents are not in them: those pictures can take up to 5 GB, which every copy would multiply. A chat from a copy says that such a picture was removed.

Here the agents have a small computer of their own: Linux with a browser and a terminal. They do what they want on it and do not ask for permission. Tabs, browser sign-ins and files stay between replies.

Open the Browser panel beside the chat to see each agent's page and latest steps. Pictures are sent only while the panel is open. Typed text is omitted from the steps but may appear in the picture.

**Show the whole computer** in the same panel opens the entire screen of the agents' computer, in every app. It has two modes. In **Agents control** you only watch. Choose **I control** to click, drag, scroll and type yourself: the agents' browser tools then wait, and an agent that needs the browser is told that you are in control. When you give control back, the agent learns that pages may have changed. Closing the screen gives control back too, and so do 3 minutes without a sign from your device. On a phone, tap to click, hold for the right button and pinch to zoom. Right-click the empty desktop for a menu with a terminal. Watching works on any connection, control only on a trusted one. A server installed before this needs a full update, because the computer itself changes.

The browser has [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home), which blocks ads and hides most cookie windows. Agents read the text of a page, so a window that is left does not stop them, but it hides the page from you. Meldbot therefore finds such a window without taking a picture and asks the agent to close it, refusing optional cookies where it can. A server installed before this needs a full update.

When a site checks the browser, Meldbot waits for the check to pass and tells the agent when one click on a checkbox or a picture puzzle is left. When the agent cannot pass it, it can call `browser_request_takeover`. You have 45 seconds to enlarge the picture, click on the page and choose **Return control** (on a phone, close the enlarged view first). This requires a trusted connection. The agent should read the page again after you return control. Only clicks are supported. The computer and browser are shared with other agents, so keep secrets out of the session.

```
You → server → gateway → computer
                  └────→ public internet
         ↓
       vault → public internet
```

- `computer` sees only the gateway: it has no access to the chats, accounts, access code, the server itself, the home network or Tailscale. The agent has no root on it.
- `gateway` lets out only traffic to pages on the public internet (`docker/gateway.js`).
- `server` gives agents no commands of its own, and the programs with accounts run in it as another user, who cannot read the database or the secret for the vault. The programs of all agents run as the same user, and each knows the address of its agent's tools. An agent that could run commands there could therefore act as another one; that is why it gets none.
- `vault` holds the private tokens and the key to the connected apps (`vault/`). It has no open port, a read-only system and no rights; only `server` shares a network with it.

This is a container, not a virtual machine, so it shares its kernel with the server. An agent deceived by the content of a page can do everything its computer allows, so do not sign it in to important accounts in the browser.

To get agents starting from scratch, delete the files of their computer: `docker compose rm -sf computer && docker volume rm meldbot_computer`, and then `bash docker/install.sh` again.

## Server (PWA)

1. Copy `.env.example` to `.env`, set `MELDBOT_PASSWORD` and `MELDBOT_ACCOUNTS=1`.
2. `npm install`, `npm run build`, `npm start`. The server runs at `http://localhost:5173`.
3. To open the app on a phone, put this port behind HTTPS, e.g. with Caddy:

   ```
   chat.yourdomain.com {
     reverse_proxy 127.0.0.1:5173
   }
   ```

4. Open the address, choose "Install" or "Add to Home Screen" and enter the access code. For `npm run code` to show a QR code too, put this address in `.env` as `MELDBOT_URL`.

`MELDBOT_ACCOUNTS=1` gives the server's users the accounts signed in on its computer. Turn it on only for trusted devices. Without it the server offers the history without models.

The files from `dist/` alone on ordinary hosting are not enough, because `server/` is what talks to the model.

## Phone (Expo Go)

1. Install [Expo Go](https://expo.dev/go) on the phone and connect it to the same Wi-Fi as the computer.
2. Once: `npm install` and `npm install --prefix mobile`.
3. `npm run phone`, then scan the QR code (iPhone: with the camera, Android: in Expo Go).

The QR code connects the phone right away to the server `npm run phone` starts on the computer.

To the phone every server is the same, whether it runs on a computer or a VPS. To add another one, open the "Servers" tab (or "Change server" when there is no connection) and scan the QR code (the button at the top left), or choose "+" and type the address, and after the connection check the access code. A server in a Tailscale network needs Tailscale turned on on the phone too.

Each server has its own code and its own copy of chats on the phone, so nothing passes between them. Removing one from the list deletes them only from the phone. The app opens on the last chosen server, and a new pairing code from `npm run phone` picks the server that issued it. Expo Go still downloads the app itself from the computer, so `npm run phone` must be running when you start it.

The connection on a home network is not encrypted, so do not use it on public Wi-Fi. The pairing code is in `~/.meldbot-phone/code.txt`; delete that file to disconnect the phones. If the computer is on several networks, give the address in the `MELDBOT_HOST` variable.

**Optional dev preview on a Linux server.** Run `npm run phone` as an unprivileged user in a system service named `meldbot-phone.service`. After a successful hourly update, in-app update or `npm run deploy` (including `--full`), the updater restarts the service only if it is running. It leaves terminal sessions alone. A restart failure logs a warning and keeps the new server running. Check `journalctl -u meldbot-phone.service` for details.

The server bundle excludes `mobile/`. Use a separate clone as the service’s working directory. For dev deploys, sync that clone separately. For a release-only preview, run this Bash script via `ExecStartPre` to check out the server’s release tag before starting Expo. Restart the preview once after the first release with this feature, since the previous updater installs the new hook.

```bash
set -e
read -r state version < /var/lib/meldbot/updates/status
if [[ $state =~ ^(done|current)$ && $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  git fetch origin "refs/tags/v$version"
  git switch --detach FETCH_HEAD
  npm ci
  npm ci --prefix mobile
fi
```

In the "Agents" tab "+" adds an agent and the pencil turns on editing groups: agents and whole groups are dragged by the handle or after a long press, and you can add, rename and remove a group in place. Tapping the agent's name in a chat opens its window with settings and the commands of that chat.

Open **Servers → Settings** to manage the selected server's accounts, limits, shared instructions, skills, vault, connected apps, pairing and updates. Available options depend on the server. Theme and language changes apply only to this phone and reload the app. Locking a server hides its offline copy until you enter the code again.

Open **Chats → Workflows** with the branching icon at the top right. A dot means a run needs your answer. Create a workflow and tell its editor in the chat beside the board what you want; a rough idea is enough. The editor plans it, writes it, tries it and explains the result. You watch the code and the board change as it types. You can edit the code yourself too, move steps on the board and undo changes. The editor is one model for all workflows; choose it in that chat. Its work uses up that account's limits, so it does not start over for each wish of an agent: those that come while it is busy are done together, and for a change it tries only what is different. On a server in containers it has commands but no browser. With Claude, hover over **Context** in the chat to see how many tokens the last reply used in all.

A workflow is a small folder of files with one `main.py`, which Python reads as a list of steps:

```python
from meldbot import *

@step(retries=2)
def fetch(input):
    return memory.fresh(feed("https://example.com/rss", hours=24), key="url", limit=20)

rated = agent("Rate", "How much does this matter to a developer?", each=fetch, returns={"url": "text", "score": 1})

@step
def best(rated):
    chosen = sorted(rated, key=lambda one: -one["score"])
    memory.later(chosen[5:], key="url")
    return [{**one, "text": get(one["url"]).words[:6000]} for one in chosen[:5]]

summary = agent("Summary", "What happened, with the figures, and why it matters to a developer.", after=best)
result = end("Result", after=summary)
```

`get`, `feed`, `words` and `parallel` fetch things from the web, `memory` lasts from one run to the next, `returns` makes an agent answer in checked JSON, and `each` asks it once for every item of a list, or not at all when the list is empty. The whole language is in `server/pipeline/meldbot.py`.

Meldbot saves the result of every step and every item. When a step fails or the server restarts, the run goes on from that step, not from the beginning. Each step also keeps its time, its tries and what it printed, with the line and the values where it failed. You see them by tapping the step, and the editor reads the same when it tests its work or when you tell it that a run went wrong. Up to three runs work at once and the others wait in line. Every run gets its own folder on the agents' computer, separate from the app and its data; workflows share that computer. Without it, the code runs on your own computer, and the app asks you first when an agent wrote it, except in a chat with full access.

The agent that creates a workflow looks after it: only that agent sees it and can have it changed, run or scheduled when you ask. Other agents, the lead included, do not see it. You can hand it to another agent at the top of the board. A workflow you create yourself, or one whose agent was removed, belongs to the lead. **Schedule** (the clock on the board) runs a workflow by itself, every hour, every few hours or once a day on the days you choose. When you ask an agent for a schedule, the result of each run comes to that chat word for word, without using up the agent's limits; the agent tells you when a run failed or did not start. A run that ends without a result stays quiet, and the editor builds workflows that do so when there is nothing new. A schedule set only on the board shows its results there. The page **Workflows** shows what is running now, what is scheduled and, under each agent, the workflows it looks after. A schedule works only while Meldbot is running on the server; a run missed by up to three hours starts once when it is back.

The app is in `mobile/`, and takes the chat logic from `src/lib/` and `core/`, shared with the computer version. `mobile/src/servers.ts` keeps the list of servers, `session.ts` the open server and `cache.ts` the copy of chats; none of them knows Expo, which only `connection.ts` plugs in. `mobile/src/crew/` draws the list of agents and the dragging: `lines.ts` works out where things land, and the shared `src/lib/layout.ts` changes the layout.

## The window at home, the app on a VPS

A simpler way without HTTPS: just the window, connected through an SSH tunnel. You need only the `electron/` folder, Node.js and a working SSH key.

1. On the VPS: steps 1 and 2 from "Server (PWA)"
2. At home: `scp -r kawre@VPS-ADDRESS:meldbot/electron meldbot-window`
3. In `meldbot-window/remote.json` enter the same address (or an alias from `~/.ssh/config`, e.g. when SSH uses another port)
4. In `meldbot-window`: `npm install`, then `npm start`

The window sets up the SSH tunnel itself and restores it after the network drops.

## Working on the code

```bash
npm run dev           # the web version, accounts through MELDBOT_ACCOUNTS=1 in .env, a separate database in node_modules/.meldbot
npm run dev:desktop   # Electron on this computer's server with live GUI updates
npm run desktop       # Electron on built files
npm test
```

The architecture is hexagonal: `core/` imports nothing from outside itself, the rest are adapters.

- `core/`: the state shared by all devices (`hub.js`), one reply from start to finish (`run.js`, `timeline.js`), what agents are doing in it (`actions.js`) and what of it stays in the chat (`trail.js`), the permission mode of a chat (`guard.js`), skills (`skills.js`), private tokens as agents see them (`tokens.js`), connected apps and the requests for a yes (`apps.js`), other programs with coding agents (`adapters.js`) and the tasks handed to them (`task-log.js`), work that outlives a reply (`background.js`) and hiding their text (`secrets.js`), an agent's tools within a reply, i.e. reading a skill and messaging another agent (`desk.js`), what it remembers of a long chat (`recall.js`) and across chats (`memory.js`), the files it keeps (`files.js`), PDFs attached to messages (`papers.js`), what an agent can do in the app itself (`control.js`), with the table of what is allowed (`access.js`) and the settings it can describe (`catalog.js`), the panel layout (`layout.js`), permission requests (`asks.js`), what the user hears about when not looking (`notices.js`), chat and settings (`chat.js`), the lead's work with the team (`lead.js`), follow-ups during a reply (`talk.js`) and the ports, i.e. what is required of a provider, the database, settings and the key vault (`ports.js`)
- `providers/`: model providers: `chatgpt.js`, `claude.js`, `antigravity.js`, the shared `acp.js` for agents with the Agent Client Protocol and `process.js` for running programs, `actions.js` for turning their tool calls into actions; `accounts.js` collects the ones with an account on the computer
- `server/`: the SQLite database (`store.js`), settings (`settings.js`), the encrypted files of agents (`files.js`), reading PDFs in a separate thread (`pdf.js`), the API and live events (`api.js`), the view of the agents' browser (`viewer.js`), connections to other programs with coding agents (`adapters.js`, `t3code.js`) over MCP (`mcp.js`), the speech recognition service (`dictation.js`), sending notifications to devices (`push.js`), Meldbot's own tools for agents (`tools.js`: MCP on `127.0.0.1`, with a secret address for each agent in a chat; between replies it keeps the connection of the agent's program, but runs no tools), putting it all together (`backend.js`), one server for two programs on a computer (`host.js`), and to start it `index.js` and `phone.js`
- `vault/`: the vault with private tokens: permissions and the log (`vault.js`), a request with a token (`request.js`), the connected apps (`apps.js`) and the calls to Composio (`composio.js`), encrypted files (`storage.js`) and the service in a container (`index.js`); `server/vault.js` connects to it or, on a computer, runs it in the app
- `docker/`: the server's containers: the installer, the agents' computer (`computer/`, where `screens.js` is the live view) and the gateway that isolates it (`gateway.js`)
- `electron/`: the window (`main.js`), the server inside the app and the `app://` protocol (`local.js`), the system vault (`vault.js`), the list of servers (`servers.js`), the screen shown while a server loads (`connecting.js`, `loading.js`), the SSH tunnel (`remote.js`)
- `src/i18n/`: interface texts and their translations
- `src/lib/`: the API client, the server's mirror on the device (`mirror.ts`), chats, the panel layout (`layout.ts`), search in chats (`search.ts`), how actions look (`activity.ts`, `deeds.ts`), the copy in IndexedDB, attachments, dictation, PWA updates
- `src/connect/`: the "Servers" window; `core/link.js` describes an address with a code and `core/entrance.js`, shared with the phone, checks it
- `src/design/`: colors, sizes and icon names shared by the computer and the phone
- `src/ui/`, `mobile/src/ui/`: basic components of the computer and the phone
- `src/components/`, `src/styles.css`: screens and their layout
- `src/skin/`: the look and animations of agents: the port (`contract.ts`), the adapter of the character library (`bloub/`) and the choice of skin (`index.ts`)

### Interface texts and languages

The code, comments and messages are in English, and the English text is also the key of its translation:

```ts
t('Remove file {name}', { name })
```

- **A new text**: write it in English inside `t()` and add its translation to `ui` in `src/i18n/pl.ts`. TypeScript reports a text without one.
- **A message from the server** (an error, a note): the server always sends English, and the screen translates it with `fromServer()`. Its translation goes into `server` in the same file, with values as `{name}`; `test/i18n.test.js` finds a missing one. A text the app does not know, e.g. from a model, is shown as it is.
- **A new language**: a file like `pl.ts` with the same keys, added to `Language`, `catalogs` and `languages` in `src/i18n/index.ts`.

Constants outside components keep the English key and are translated only when drawn, because the language can change while the app is running.

### A shared look of screens

Colors, sizes and animation times are in `src/design/tokens.ts`: the computer gets them as CSS variables (`css.ts`), the phone through `mobile/src/theme.ts`. Screens are made of components with the same names (`Round`, `Button`, `Field`, `Row`, `Sheet`…) from `src/ui/` and `mobile/src/ui/`; `src/design/contract.ts` describes the properties that mean the same on both. A change in one of these places changes all screens.

A new icon is a name in `src/design/icons.ts` and its drawing in the `Icon.tsx` of each platform that uses it. Add a new component only when two screens need it: a file in `ui/`, and the shared properties in `contract.ts`. `test/design.test.js` rejects a screen with its own color, button or field.

### Another look of agents

The Jelly and flat renderers share the same saved shapes, expressions and motion. Set `style` in `src/skin/style.ts` to `jelly` or `flat` for both desktop and mobile.

Write a skin that fits the `Skin` type from `src/skin/contract.ts` and point to it in `src/skin/index.ts`; the rest of the app does not change. The smallest example is `test/letters.tsx`, which `test/skin.test.js` uses to check that the swap works.

### Problematic sessions

`test/sessions/` replays chats that once went wrong: only the program with the account is fake, the rest (adapter, core, database, API, state on the device) is real. A new case is a new file with the fields `seen` (what happened), `accounts` (how the program behaved) and `play` (what the user does and should see). After every session the test also checks the common rules: nothing hangs, no message is lost, and the lead's plan does not reach the screen.

### A new kind of action

The server sends each action with a `kind`, e.g. `search` or `command`; the providers name it in `providers/actions.js`. A new one needs an entry in `src/lib/activity.ts`, an icon (see above) and its texts, for while it lasts and for when it is done, translated in `src/i18n/pl.ts`. An app that does not know a kind shows it as a tool.

### A new command or setting

A new command in `server/api.js` needs a line in `core/access.js` that says whether agents may use it; `test/control.test.js` fails without one. One they may use also needs an action in `core/control.js`. A new setting needs an entry in `core/catalog.js`, so that agents can tell the user about it.

### A new subscription

1. Add a file in `providers/`. An agent with ACP is configuration only, like `antigravity.js`; other APIs implement `reply()`.
2. Add it to the list in `providers/accounts.js`.

The settings form, validation and encryption come from the description of the fields (`fields`). Before connecting a subscription, check that its terms allow use in other apps.

Clicking an agent opens the latest chat with it; older ones can be found, opened and deleted in the search window (the magnifier). On the computer and in the browser it searches titles and messages, ignoring accents, and opens the chat at the latest message found. Attachments: images, text files up to 400 kB and PDFs up to 25 MB. A PDF is read on the server as soon as you add it: agents get the text of each page, and a picture of pages without text, such as scans (up to 500 pages, 400,000 characters and 20 pictures; Meldbot says which pages did not fit). The file stays in the server's database until its chats are deleted, other devices keep only its name and number of pages, and a click opens it. A PDF locked with a password asks for it in the message field. The password is used once, to read the file, and is not saved; the original stays locked, so whatever you open it in asks for the password again. What was read from it is stored like that of any other PDF.

### Dictation

The microphone in the message field turns speech into text, which you can correct before sending. On the "Dictation" page of the server settings enter the speech recognition service:

- **Address**: any service with OpenAI's `POST /audio/transcriptions`, e.g. `https://api.openai.com/v1`, `https://api.cohere.com/v2` or your own `http://100.64.0.1:8178/v1`. Meldbot adds `/audio/transcriptions` after a version such as `/v1` and `/v1/audio/transcriptions` to a bare address; any other path stays as it is. Plain `http://` is accepted only in a private network.
- **API key, model, language**: only if the service needs them. The language is a code such as `pl`; without it the service decides.

These settings belong to the server, so they apply to every device connected to it, also a new one. To have them filled in from the start, put them in the server's `.env` (for a server in containers, the one in the install folder) as `MELDBOT_DICTATION_URL`, `MELDBOT_DICTATION_MODEL`, `MELDBOT_DICTATION_LANGUAGE` and `MELDBOT_DICTATION_KEY`; only the address is needed. What is saved in the app comes first, and removing the service there turns dictation off despite `.env`.

The device records up to 5 minutes as WAV (16 kHz, mono), and the Meldbot server sends it as `multipart/form-data` with `file`, `model` and `language`, and the key as `Authorization: Bearer`. The answer is JSON with `text`. Meldbot does not keep the recording; what the service does with it is up to the service. The key is kept like the keys of models and never comes back to a device. For a server in containers, `localhost` is the container itself, so use an address it can reach, and let its network in if the service filters by address.

Browsers and the desktop app give access to the microphone only over HTTPS or on the same computer, so for dictation open the `https://` address of the server, which the installer turns on in a Tailscale network. The phone app does not need it. Without a service, dictation works only in browsers that recognize speech themselves; the browser's vendor (e.g. Google or Apple) then hears it.

Shortcuts: Ctrl/Cmd+K new chat, Ctrl/Cmd+B agents panel, Ctrl/Cmd+Shift+S change server, Shift+Enter new line.
