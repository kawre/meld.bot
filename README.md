# Meldbot

A minimalist chat with the models from your ChatGPT, Claude and Google Antigravity subscriptions. One React codebase runs as a desktop app (Electron) and a PWA, and there is a phone app too.

One Meldbot server holds everything: chats, memory, settings and work in progress. The computer, the browser and the phone show its state live, so every screen shows the same.

There is one agent, Meld Bot, and it does everything: it answers, searches, writes, runs commands, uses your apps and keeps its own files. Bigger work it hands to [other programs](#custom-adapters) with coding agents, such as T3 Code, or to workflows. It knows the same about you everywhere: one memory, one set of instructions and skills, and one model unless you pick another for a chat.

## The main chat and threads

The **main chat** is always there, at the top of the sidebar. Talk about anything in it. "Start afresh" in its menu gives you an empty one and keeps the old one as a thread.

A **thread** is a chat for one matter you come back to, e.g. your investments, a trip or your training. It stays in the sidebar under the main chat until you archive it. Threads are not sorted by date: they keep the order you give them, by dragging, with Alt and the arrow keys, or with "Move up" and "Move down" in the menu.

Threads form a **tree**: any thread can have threads of its own, as deep as you like. "New thread under this one" in the menu of a thread, or the plus that shows when you point at it, opens an empty one there, and a thread opened from a message in a thread goes under that thread too. "Move under another thread" moves one together with everything below it. The arrow beside a thread folds its branch; the number says how many threads are inside, a dot that there is something new, and each device remembers what you folded. From the fifth level on, threads are not moved in any further, so that their names stay readable, and say what they are in instead. When you delete a thread, those right under it move one level up, and "Undo" puts them back; when you archive one, those under it stay on the list. Threads opened from other threads before there was a tree take their places in it by themselves, once.

- **Name, icon and colour**: so that you recognize a thread at a glance, also in search, in notifications and above the chat. Meld Bot names a thread by its area or topic, e.g. "Travel", not by a person, and a name you give stays. Meldbot picks an icon from the name; you can choose another of over fifty, and one of ten colours.
- **Purpose**: what the thread is always for and what to keep to in it. Meld Bot gets it with every message there, so you say it once. Other chats see it beside the name of the thread, so that Meld Bot knows what belongs there.
- **A light start**: a thread shares the memory, the instructions and the skills, but not what was said in other chats. "Open a thread about this" under a message takes only that message along, up to 1500 characters. Meld Bot looks into other chats with a search when it needs to; it finds a thread by its name and purpose too.
- **Notes on every chat**: in the background Meld Bot keeps short notes on what each thread is about: decisions, results, dates and what is still open. Other chats do not carry them along: they only get a short list of the twelve latest threads: what each is for, and a sentence on how it stands. This is how Meld Bot knows what "the trip" or "as we agreed" means, and looks up the notes of that thread. The list leaves out archived threads, which a search still finds. Threads from before this version get theirs little by little, the latest first. "Notes" in the menu of a chat shows its notes, and you can correct them there.
- **Keep only in this thread**: a switch in the settings of a thread. Nothing said there goes into the shared memory, and other chats do not see the thread, in the list, in a search or in its notes. It keeps notes for itself. What the memory already took from it before stays until you forget it.
- **The way back**: "Send the outcome to the main chat" sums the thread up there in a few sentences, so that the main chat knows it from now on.
- **Archive**: hides a thread without deleting anything. It is under the list, search finds it, and a new message brings it back.

You do not have to set a thread up yourself. Tell Meld Bot what you want to take up, e.g. "I want to start investing, let's keep it in a thread of its own": it opens the thread with a name, an icon and a purpose, starts the work there at once, and leaves a link in the chat you are in, with the latest that was said there. When a thread is only its idea, it asks first. A purpose always needs your yes, because it holds for every message in the thread. It can start work in up to five new threads in one reply, and only when you have just written to it; a thread it opens from a chat that asks about everything asks about everything too, and full access never goes along.

When a thread for the matter is already there, Meld Bot keeps the main chat light and passes new work on to it: ask in the main chat for one more trip, and it goes to "Travel". The work starts there at once, or after the reply being written there, with the model, the notes and the purpose of that thread. A link stays in the chat you are in, and the message in the thread says where it came from. It passes work on only when you have just written to it, at most five times in one reply together with new threads, and work passed on cannot be passed further. Your permissions stay behind: what cannot be undone needs your yes in that thread, work from a chat that asks about everything asks about everything there too, and full access does not hold for it.

Pick the account and the model on the page "Model" of the Meld Bot settings (the button beside the main chat), or in the panel above a chat. The workflow editor can have a model of its own.

A single chat can also have its own account, model and effort: press the name of the model below its message field, or on the phone open the sheet of the chat. Chats without a choice of their own follow Meld Bot. You can switch in the middle of a chat: from the next reply on the other account answers and gets the same history, notes and memory. The replies of such a chat, its notes and its summaries use up the limits of that account; workflows started from it use the model of Meld Bot, or the one picked for a step.


While working, Meld Bot writes what it is doing, e.g. what it is looking for. You can add something then: it takes it into account right away, without starting over. If the reply has already ended, the follow-up becomes the next question. Chats work at the same time, so one long task does not hold up the others.

Above the message field you see what Meld Bot is doing right now: searching, running a command, using the browser, working with files or reading a skill. "Steps" there shows what it has already done in this reply. Tasks and workflows running in the background are listed there too. Tap the heading of the list to fold it into a short summary of how many are in progress, waiting or waiting for you; each device remembers the choice.

You can edit a message you sent. The last question is asked again and its reply replaced; an earlier one continues in a copy of the chat, so nothing is lost. "Continue in a copy from here" under a reply makes such a copy too, to take the chat in another direction.

When Meld Bot needs you to decide between a few clear options, it shows them in the chat as buttons: pick one, mark several and confirm, or write something else if that is allowed. It goes on from your answer. While a question waits, a bar above the message field says so, also when the question has scrolled away; press it to go back there. You can also ignore the buttons and just write a message; the question then closes. A pick is only an answer, never a permission: requests to run a command or change something still appear separately above the message field.

You can react to any finished message with an emoji: with the smiley beside it, or with a long press on a phone. Meld Bot hears about your reactions with your next message, and may react to yours.

A line marked "New" shows where the messages you have not seen yet begin, also when you looked away in the middle of a reply. If they do not fit on the screen, the chat opens at that line instead of at the end. The line goes away when you write something or come back to the chat later. What you read on one device is not new on the others.

A long chat opens with its latest messages. The older ones load as you scroll up, or with "Show older messages" at the top. Search results open with nearby messages. Use "Show newer messages" below them to move forward or the down arrow to return to the latest message.

## Skills and instructions

Memory, instructions and skills are in the Meld Bot settings (the button beside the main chat), and hold in every chat and thread. The **memory** is what Meld Bot has learned about you: it writes it itself after each chat, line by line and only from what you said yourself, and you can read and correct it. Each fact shows the chats it comes from, and you can forget one with one tap. Facts from before this version have no source. When you delete a thread, what the memory took from it stays, and Meldbot offers to show you these facts so that you can forget them. It holds what matters everywhere, such as lasting preferences; what is only about one matter stays in the notes on its thread. The **instructions** are yours, and it never changes them without your yes.

A skill is a name, when to use it and what to do. Meld Bot reads one by itself when it fits, or you start a message with its name, e.g. `/weekly-menu for two`. Type "/" to list available skills. "From a file" imports a `SKILL.md` from another agent program, or any text file.

## Notifications

Turn on **Notifications** in the user settings, on each device separately; they are off by default. You hear about a reply you have not seen, a question with buttons, and a request for permission or a private token. That includes replies about work that ended in the background. Under it, pick **Important** (the default) or **All**. With Important, Meld Bot judges in each reply whether it is worth a notification, without an extra call to the model, so confirmations and small steps only leave the unread mark. Questions, requests, failed replies and tasks that failed or wait for you always arrive, and so does a reply without a judgement, unless it only started work or reports a step. Replies that follow within 20 seconds in the same chat replace the notification without another sound where the system allows it; the Android app may still make one. Meldbot waits 3 seconds first and stays quiet when the chat is open in front of you on any device. A click opens the chat, or the board of the workflow.

- **Browser and installed PWA, on a computer or a phone**: Web Push, also when Meldbot is closed. The address must use HTTPS (`http://localhost` works too). On an iPhone or iPad add Meldbot to the Home Screen first, then turn notifications on in the installed app. The server makes its own keys on the first start and keeps them in its database, so there is nothing to set up. It must be able to reach the push services over HTTPS (port 443). The text is encrypted, so the push service cannot read it.
- **Desktop app**: system notifications for the server open in the window, while the window is open, also minimized. On macOS they need a signed package.
- **Phone app**: not in Expo Go. They need a build of your own: run `eas init` in `mobile/`, which adds the project ID, set `ios.bundleIdentifier` and `android.package` in `mobile/app.json`, add the credentials (`eas credentials`: an APNs key from a paid Apple Developer account for iPhone, an FCM V1 service account key for Android, together with `google-services.json` set as `android.googleServicesFile`), and make a new build with `eas build`. The setting shows only in such a build. These notifications go through Expo, Apple and Google, so they carry the name of the chat or workflow and a general sentence, never the text of a reply.

Web and desktop notifications request a picture of the chat: the icon of the thread, or Meld Bot for the main chat. The browser or operating system decides where it appears and may keep the app icon, especially on macOS and iOS. Windows can show the app identity separately. If drawing fails, Meldbot uses its app icon. The native phone app keeps its usual icon.

A device you revoke stops getting them, and so does one you lock while it is online. A run started on the board by hand, or scheduled only there, sends no notification when it ends or asks something on the board.

## What Meld Bot can do in the app

Ask, and it does in Meldbot what you could do yourself: "open a thread for my Spanish", "write less formally from now on", "delete the chat about the trip".

- **Right away**: open a thread and start work in it, pass work to one that is already there, name, copy or archive one, change its icon and colour, open one under another or move it there, restore a deleted one, tell the main chat what came out of one.
- **After your yes** (on a server in containers right away): change the model, the instructions and skills, delete a chat, stop a reply in another chat, change a title you gave yourself. The purpose of a thread needs your yes everywhere. The request shows the old and the new text, and each change needs its own yes.
- **Only look**: the settings. Meld Bot can tell you what there is, what it is set to and where to change it, but cannot change it. Of keys, addresses and codes it knows only whether they are set.
- **Never**: write as you, answer permission requests, change the permission mode of a chat, change the order of threads that stand side by side.

`core/access.js` has the whole list.

## What an agent is doing

While it works, an agent writes a message only when there is something worth reading, e.g. a finding or a change of plan. A step such as "Comparing three sources" shows beside its moving dots and leaves no trace in the chat. Above the message field you see the tools it uses.

Agents talk about results in everyday words, also when they lead programming work: what you have now, what is not ready and what they need from you. Ask for the technical details and you get them.

The chat shows the actions that matter to you: messages to coding agents, workflows, connected apps, reading a token, and changes to threads and settings. The steps of the work itself, such as commands, searches, pages and files, stay hidden; while they last you see a few words beside the moving dots. To see them too, turn on **Show technical actions** in the user settings (on the phone: Settings), on each device separately. Requests for your permission always show.

Every action is saved with the chat, in the order it happened, in everyday words: what it was, the website, file or app it was about, and whether it waits for you, runs, is done, failed or was refused. A longer row of finished actions folds into one line; tap it to see them all. Commands, raw inputs and results, logs and error texts from other programs stay out of sight until you open "Technical details". A permission request always shows exactly what you would allow. Only what shows by itself, such as a status, a feeling or a reaction, has no line there. Saved are up to 2000 characters of each input and result and 100,000 in one reply, with what looks like a password or a key hidden. The hiding goes by known forms of secrets, so it cannot recognize every one. Text typed into web pages and the contents of those pages are not kept.

## Permissions

**On a server in containers** agents never ask about what they do there: they run commands, change and delete things in Meldbot, and create and run workflows on their own, and there is no mode to choose. A mode a chat had before counts no more. You still see every action. Only what reaches your accounts and computers elsewhere waits for your yes: changes in [connected apps](#connected-apps), and work for [other programs](#custom-adapters) as long as "Ask me before each task" is on for them. When nobody answers for 15 minutes in the background, it counts as a no.

**On your own computer** agents work as you, so below the message field you choose how freely they work **in this chat**:

- **Ask about everything**: each action that changes something or reaches outside waits for your yes: commands, the browser and the web, files, apps, tokens, other programs and changes in Meldbot. No question comes before looking at what is already in Meldbot (skills, the agent's own files, settings, workflows), naming the chat or showing a status or a feeling.
- **Usual permissions**: the default, and what every chat had before the modes. Agents ask before risky steps, as the sections below describe.
- **Full access**: nothing waits. Agents run commands, use your apps and tokens, and change and delete things without asking. You still see every action.

The mode belongs to one chat, so full access given for one task does not spread to the others. It counts at once, also for a reply in progress. Only you can change it, over a connection nobody can read or tamper with (making it stricter works anywhere): agents have no tool for it. A copy of a chat never has full access. Steps of workflows always have the usual permissions.

Work nobody may be watching, such as the end of a task in the background, waits 15 minutes for an answer. After that it counts as a no, and the rest of that reply is refused without waiting. A schedule still runs only code you have run or allowed yourself, also when the chat has full access.

What the modes cannot reach, because the program of the account does not ask Meldbot:

- **ChatGPT**: searching the web happens at OpenAI. A reply that starts in "Ask about everything" has no search; one already going on keeps it until its end. Generating pictures and commands that your rules in `~/.codex/rules` or Codex itself consider safe do not ask.
- **Google**: `agy` does not ask about what its own rules allow, e.g. writing to the temporary folder.

## Feelings and chat titles

An agent can show how it feels about its work: for a few seconds the dots beside its reply move differently, e.g. bounce when it is happy or tremble when it is worried. There are seven feelings: happy, excited, curious, surprised, focused, worried and sad. With reduced motion in the system, the dots only change their spacing.

Meld Bot usually gives a new thread a short title too, and another one when you ask or when the main topic changes for good, at most once in a reply. A passing question does not change it, and a thread with a purpose keeps its title as long as that purpose holds. Until then the title is the beginning of your first message. When it changes the name of a chat you already know, a line above the message field tells you, with "Undo", until you write there again. After a reply it may suggest your next message: it shows in grey in the empty message field, and Tab puts it there to send or change. A title you gave yourself always stays.

The interface is in English and Polish. It follows the system language by default. Change it in "User settings" on the computer or in "Servers" → "Settings" on the phone. Agents reply in the language you write in.

## Pictures from agents

An agent can show a picture as part of its reply: from the web, from its own files or, on a server in containers, from the agents' computer. Pictures that ChatGPT and Gemini generate appear by themselves. The server fetches a picture from the web once, only over HTTPS and only from public addresses, and keeps it with the message, so your devices never contact the site. PNG, JPEG, GIF and WebP work, up to 4 MB each and four in a reply.

The address of a picture can carry text out of a chat. On your own computer, agents cannot open any address they like without asking, so there a picture from the web waits as a card with the name of the site and loads when you choose **Show the picture**. On a server in containers agents have their own browser anyway, so it loads at once.

## A chat without an end

You can keep the main chat and every thread for as long as you like. Each reply gets the latest messages word for word and short notes on everything before them, so it uses about as much of your limit after a year as it did after a day. The model writes the notes in the background, once for many messages: facts about you, decisions, what you allowed, dates and matters still open. For exact words Meld Bot searches the older part of the chat itself, with the files you attached there, and other chats when you refer to them. Nothing is ever removed from the chat you see.

## Files of Meld Bot

Meld Bot has files of its own, which stay between chats and are the same in all of them: notes, drafts, results and what you add for it. They are texts and images, up to 3 MB each, 400 files and 200 MB in all. You see them in the chat panel (the button at the top right), where you can open, add, download and delete them. On the phone, "Download" opens the system share sheet. The list leaves out files with a dot at the start of the name, which Meld Bot keeps for itself, such as `.memory.md` with its memory: "Delete all" does not touch them. A file you add loses such a dot, so it always shows.

Only Meld Bot and you can read them. It reaches them only through its own tools, at a secret address. They lie in `files/` next to the database, encrypted together with their names.

- **On a computer** the key is in the system's password store. Agents' programs work as you, so a command you allow could still get to it: read what you allow, and be careful with allowing everything until the end of a reply.
- **On a server in containers** agents' programs run as another user, who can open neither the files nor the key.
- **On a server started with `npm start`** and with `npm run phone` alone, nothing would protect the key, so agents have no files there. `MELDBOT_PLAIN_FILES=1` in `.env` turns them on for `npm start` anyway; a program that tries hard enough can then read them.

This protects the files, not what is said about them: whatever is written in a chat is no longer private. On a computer, programs also keep some history of their own (Antigravity in `~/.gemini`), and other agents' programs may be able to read it, like the chat database.

## Private tokens and passwords

Meld Bot can use your private tokens, e.g. for GitHub, without seeing them. Add one on the "Vault" page of the server settings: its name, what it is for, the addresses it may be sent to and whether Meld Bot may use it. It asks the vault to send a request, and the vault adds the token itself and returns only the answer. Meld Bot can also ask for a new token in the chat: you see its name, purpose and addresses, and type it into a protected field. It goes straight to the vault, and Meld Bot hears only whether you saved it. Below the tokens you see which one was used, for what address and when, refusals included.

- The vault sends a token only over HTTPS and only to the addresses you listed. It does not follow redirects, refuses private networks and hides the token if the answer repeats it.
- A saved token never comes back to any device. To add an address, change the header or let Meld Bot read the token, paste it again; so somebody who gets into your Meldbot can use the tokens there, but not take them.
- "Meld Bot may read its text" is off by default. Command-line programs need it, but then the text goes to the model and may stay on the computer that all agents share. Meldbot hides it in chats and steps, nowhere else.

**Passwords to files** are kept in the same vault, e.g. for statements a bank sends as locked PDF files. Choose "New password" on the page, or let Meld Bot ask for one in the chat. With it Meld Bot opens a locked PDF or ZIP, wherever the file is: at a public https address, such as the link a connected app gives for an attachment, or on the computer it works on. This works in steps of workflows too.

- The vault gives the password only to the part of the server that opens the file. Meld Bot gets what is inside, never the password, and has no switch to read it. It is hidden if the opened text repeats it, unless it is shorter than 8 characters: those could not be told from ordinary words and numbers. A page shown as a picture is not checked.
- Of a ZIP it gets the list, and then one file at a time: a PDF, a picture or a text. Files up to 25 MB work. Other locked files, such as Office documents, 7z and RAR, do not.
- On your own computer each file waits for your yes, unless the chat has full access. A step of a workflow always asks there, and after 15 minutes without an answer it counts as a no. After five wrong passwords in a reply Meld Bot cannot try any more.
- A locked PDF you attach to a message still asks you for its password yourself, and that one is not saved.

What protects the tokens and passwords depends on where Meldbot runs:

- **On a server in containers** the vault is a container of its own. No agent runs in it, the agents' computer has no way to it, and only the Meldbot server knows the secret it answers to. The tokens are encrypted with a key from `.env` in the install folder. This protects a copy of the vault's volume, not the whole disk: whoever is root on that server can read everything. Without that `.env` the tokens are lost, so keep the originals.
- **On a computer** the vault runs inside the app, and the system's password store encrypts the tokens. Agents' commands work as you there, so one you allow could get to them.
- **With `npm start`, `npm run dev` and `npm run phone` alone** there is no safe place for the key, so there is no vault.

The vault controls where a token goes, not what is done with it there. An agent deceived by a page can do everything the token allows at its addresses, so create tokens with the narrowest permissions. Services that want the token in the address or in the body of a request, e.g. Telegram bots, do not work with it.

## Connected apps

Agents can use your other apps, e.g. Gmail, Google Calendar, Drive or Notion, through [Composio](https://composio.dev). On the page "Connected apps" of the server settings paste the API key of a Composio project, connect an app (you sign in on Composio's page, in your own browser) and allow Meld Bot to use it. At first it may not.

- With usual permissions, and always on a server in containers, reading runs at once. Anything that sends, changes, deletes or cannot be judged needs your yes for that one call, and the request shows the app, the account and the whole content. What you agreed to is exactly what is sent, once. "Until the reply ends" does not apply here.
- What an action does comes from Composio's marks, which it gives "on a best-effort basis". When there is no mark, or the name does not clearly say that the action only reads, Meldbot asks.
- Steps of workflows can use the same apps, also on a schedule. Reading needs nobody there; anything else waits for your yes, and after 15 minutes without an answer it counts as a no.
- The log on the page shows what was done, without contents.
- Agents get at most 30,000 characters of an answer, marked as material and not instructions. That helps against messages that try to give orders, but does not rule them out: an agent that may read your mail can be deceived by it, and what it read goes to its model.

**What Composio can see.** Everything passes through its servers: it holds the sign-ins to your apps, and by default keeps what was sent and what came back for up to a year. Turning that off is a paid option there. Instead of your name it gets a random id. The free plan has 10,000 calls a month (as of December 2026). Disconnecting an app deletes the sign-in at Composio and asks the app to withdraw the access; removing only the key leaves the sign-ins there.

The key is kept where the private tokens are, with the same protection and the same limits (see above), so without a vault there are no connected apps. Not supported: sending files, more than one account of an app, and apps that need their own registration at Composio.

## Custom adapters

Agents can lead coding agents in other programs: hand out tasks, read the answers and send corrections until the work is done. The first adapter is for [T3 Code](https://github.com/pingdotgg/t3code), which itself runs Claude Code, Codex and others in the projects on your computer.

1. On the "Connections" page add T3 Code with its `https://` address, the one your phone uses, e.g. in your Tailscale network. The computer with T3 Code has to be on, and the server has to reach it.
2. Press "Sign in", open the page and choose how much agents may do there. With "Read only" they can only look.
3. The browser ends at an address on `127.0.0.1` that does not open. Copy it whole and paste it in Meldbot within a minute.
4. In the settings of the adapter allow Meld Bot to use it. At first it may not.

- By default every task, message, stop and archiving needs your yes, with the whole text shown. A chat with full access does not ask, and one that asks about everything always does. You can also turn the question off for an adapter; then agents work with it on their own, and coding agents there can change files and run commands.
- A task goes on in the background. When it ends, the agent that started it hears of it in the chat the task belongs to, also after a restart of the server or when the computer was asleep. News is saved before it is passed on and is marked as read only once the agent has taken it in; until then Meldbot keeps trying, also when the connection, the sign-in or the model fails. The same holds for news from workflows. When a coding agent waits for you, you hear of that once. Until it ends, it shows above the message field of that chat, with what the coding agent says it is doing: investigating, implementing, testing, waiting for checks or for you. While a task goes on by itself, e.g. waits for automatic checks, only that changes and the agent stays quiet. It writes when the task ends, fails or asks something, or after an hour without an end, and then it also knows what the coding agent reported in the meantime. Meldbot asks for that status at the end of each task and message it sends, and until the agent gives one the task just shows as working.
- A task belongs to the chat it was started in, the main one or a thread, and its news comes there. A message to an earlier task goes on in the chat that already leads it.
- Every task has a short number, e.g. #3, shown with its title above the message field, in requests for your yes and in the news about it. Say "change #3" or describe the task: agents see the list of tasks from the chat with every message, also finished ones, and write to the same coding agent again. A number works in other chats too.
- The Tasks tab in the chat panel (the button in the top right corner) lists the tasks and workflows of the chat: those going on first, then earlier ones. Choose one there, or press its number or news in the chat, to see only the messages about it. "Show the whole chat" or sending a message brings everything back. A message belongs to a task when it names it, hands it out, writes to it or answers news of it, together with the question it replies to; a remark that does none of these stays out.
- When you drop a task, tell the agent to remove or archive it. It is stopped if it is still going on, and settled in T3 Code. Nothing is deleted, and a new message to the task brings it back.
- An agent can choose how hard the model of a task thinks (its effort), e.g. "medium" or "high", when it starts the task or writes to it later. Say which one you want; the request for your yes shows it. The levels come from T3 Code and differ between models. When none is chosen, a new task uses the default of its model in T3 Code, which for some models is "low", and an earlier task keeps the one it has. A new level counts from the next turn: a message to a task that is still working may be taken in by the current turn, at the earlier level. To choose an effort for a new task, the agent has to name a model too, because T3 Code does not tell other programs which model it would pick by itself.
- An agent can send up to eight files along with a task or a message: pictures, PDFs and texts from the chat, and its own files. The request for your yes lists them. It cannot send files from a disk by their path.
- A coding agent can send pictures back, e.g. screenshots of what it has changed: PNG, JPEG, GIF or WebP, up to 4 MB each and four for each task or message. T3 Code itself does not give files to other programs, so the coding agent stages them in order at a secret address on your server (`/stage`) and then commits the batch (`/commit`) with a caption. The agent leading the task gets the ids of the images with these texts, together with the next answer of the coding agent, and shows them with `show_task_pictures`, in the language of the chat. The images appear together in one group with a shared timestamp, are stored on the server up to a 5 GB total limit (`MELDBOT_IMAGES_MAX_BYTES`, removing the oldest automatically when full), and show a placeholder in the chat if an old image was removed. This needs `MELDBOT_URL` in `.env` (the installer for servers sets it when it knows the address), and the computer with T3 Code has to reach that address. In the app on a computer and with `npm run phone` it does not work. The agent leading the task knows the images only from the captions.
- When Meld Bot notices a problem in Meldbot itself, or you report one, and T3 Code has the `meld.bot` project, it offers to have it fixed there. It asks before it starts, and again before the finished fix is merged and released.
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

The icon at the bottom of the sidebar shows where the open server runs: a computer or the cloud. Hovering over it unfolds a panel where you switch servers and open settings. **Server settings** (the server's state and version, accounts, private tokens, connecting devices) are shared by all devices, while **user settings** (language, theme, notifications, lock) apply only to the one you are using.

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
- `server` gives agents no commands of its own, and the programs with accounts run in it as another user, who cannot read the database or the secret for the vault. Commands run there could reach the sign-ins of those programs; that is why agents get none.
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

Open **Chats → Workflows** with the branching icon at the top right. A dot means a run needs your answer. Create a workflow and tell its editor in the chat beside the board what you want; a rough idea is enough. The editor plans it, writes it, tries it and explains the result. You watch the code and the board change as it types. You can edit the code yourself too, move steps on the board and undo changes. Meld Bot does every step that needs a model, with the same memory, instructions and skills as in chats. Press such a step to pick another account, model and effort for it; without a choice it follows Meld Bot. The editor is one model for all workflows; choose it in that chat. Its work uses up that account's limits, so it does not start over for each wish of an agent: those that come while it is busy are done together, and for a change it tries only what is different. On a server in containers it has commands but no browser. With Claude, hover over **Context** in the chat to see how many tokens the last reply used in all.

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

Steps done by Meld Bot can also use your [connected apps](#connected-apps), [private tokens and passwords to files](#private-tokens-and-passwords), and Meld Bot's own files, e.g. to read a statement that comes by mail as a locked PDF every morning and update your notes. Name the app and the password in the prompt; the password itself never gets there. The editor sees the names of what is connected and allowed, never what is inside, and builds the steps so that one short question is enough on a day without news. Python steps cannot use apps, tokens or passwords themselves: they get what an earlier step has read. When a sign-in has expired or a file does not open, a workflow the editor builds should fail or say so, not end as if there was nothing new.

Meldbot saves the result of every step and every item. When a step fails or the server restarts, the run goes on from that step, not from the beginning. Each step also keeps its time, its tries and what it printed, with the line and the values where it failed. You see them by tapping the step, and the editor reads the same when it tests its work or when you tell it that a run went wrong. Up to three runs work at once and the others wait in line. Every run gets its own folder on the agents' computer, separate from the app and its data; workflows share that computer. Without it, the code runs on your own computer, and the app asks you first when an agent wrote it, except in a chat with full access.

Meld Bot sees all workflows in every chat, and can have them changed, run or scheduled when you ask, whoever made them. **Schedule** (the clock on the board) runs a workflow by itself, every hour, every few hours or once a day on the days you choose. When you ask Meld Bot for a schedule, the result of each run comes to that chat, the main one or a thread, word for word, without using up your limits; Meld Bot tells you when a run failed or did not start. A run that ends without a result stays quiet, and the editor builds workflows that do so when there is nothing new. When that chat has been deleted, the results come to the main chat. A schedule set only on the board shows its results there. The schedule says where its results go. The page **Workflows** shows what is running now, what is scheduled and all workflows. A schedule works only while Meldbot is running on the server; a run missed by up to three hours starts once when it is back.

The app is in `mobile/`, and takes the chat logic from `src/lib/` and `core/`, shared with the computer version. `mobile/src/servers.ts` keeps the list of servers, `session.ts` the open server and `cache.ts` the copy of chats; none of them knows Expo, which only `connection.ts` plugs in. The icons of threads come from `src/design/drawings.ts`, as in the computer version.

## The window at home, the app on a VPS

A simpler way without HTTPS: just the window, connected through an SSH tunnel. You need only the `electron/` folder, Node.js and a working SSH key.

1. On the VPS: steps 1 and 2 from "Server (PWA)"
2. At home: `scp -r kawre@VPS-ADDRESS:meldbot/electron meldbot-window`
3. In `meldbot-window/remote.json` enter the same address (or an alias from `~/.ssh/config`, e.g. when SSH uses another port)
4. In `meldbot-window`: `npm install`, then `npm start`

The window sets up the SSH tunnel itself and restores it after the network drops.

## Moving from several agents

Versions before this one had several agents. The first start moves everything to Meld Bot, once, and leaves the originals in place:

- **Chats** all stay. The latest chat with Meld Bot becomes the main one, the latest with each other agent becomes a thread, and one of an agent you made yourself takes, as its purpose, what it was for. It is named by its topic, and Meld Bot still finds it when you mention the old agent. Older ones go to the archive, unless you gave them a title.
- **Memory** of every agent is joined into one. **Files** move over; one whose name is taken gets the name of its agent added.
- **Instructions** of each agent become a skill for its matters, next to the skills it had. Those of Meld Bot join the shared ones.
- **Workflows and schedules** stay as they were. A step that names a former agent keeps its model and instructions.
- **Private tokens, connected apps and other programs** that any agent could use, Meld Bot can use now. What none could use stays off, so have a look at the list of each.

When something is not ready yet, e.g. the vault, the rest goes on and that part is tried again until it works.

## Working on the code

```bash
npm run dev           # the web version, accounts through MELDBOT_ACCOUNTS=1 in .env, a separate database in node_modules/.meldbot
npm run dev:desktop   # Electron on this computer's server with live GUI updates
npm run desktop       # Electron on built files
npm test
```

The architecture is hexagonal: `core/` imports nothing from outside itself, the rest are adapters.

- `core/`: the state shared by all devices (`hub.js`), one reply from start to finish (`run.js`, `timeline.js`), what agents are doing in it (`actions.js`) and what of it stays in the chat (`trail.js`), the permission mode of a chat (`guard.js`), skills (`skills.js`), private tokens and passwords as agents see them (`tokens.js`), files opened with such a password (`locked.js`), connected apps and the requests for a yes (`apps.js`), other programs with coding agents (`adapters.js`) and the tasks handed to them (`task-log.js`), work that outlives a reply (`background.js`) and hiding their text (`secrets.js`), an agent's tools within a reply, i.e. reading a skill (`desk.js`), what it remembers of a long chat (`recall.js`) and across chats (`memory.js`), the files it keeps (`files.js`), PDFs attached to messages (`papers.js`), what an agent can do in the app itself (`control.js`), with the table of what is allowed (`access.js`) and the settings it can describe (`catalog.js`), what a thread takes along and brings back (`threads.js`), its icon, colour and place (`marks.js`), what former versions had for several agents (`former.js`) and moving it to the one there is now (`unite.js`), permission requests (`asks.js`), what the user hears about when not looking (`notices.js`), chat and settings (`chat.js`), follow-ups during a reply (`talk.js`) and the ports, i.e. what is required of a provider, the database, settings and the key vault (`ports.js`)
- `providers/`: model providers: `chatgpt.js`, `claude.js`, `antigravity.js`, the shared `acp.js` for agents with the Agent Client Protocol and `process.js` for running programs, `actions.js` for turning their tool calls into actions; `accounts.js` collects the ones with an account on the computer
- `server/`: the SQLite database (`store.js`), settings (`settings.js`), the encrypted files of agents (`files.js`), reading PDFs in a separate thread (`pdf.js`), unpacking ZIP files (`zip.js`), the API and live events (`api.js`), the view of the agents' browser (`viewer.js`), connections to other programs with coding agents (`adapters.js`, `t3code.js`) over MCP (`mcp.js`), the speech recognition service (`dictation.js`), the service that reads aloud (`speech.js`), sending notifications to devices (`push.js`), Meldbot's own tools for agents (`tools.js`: MCP on `127.0.0.1`, with a secret address for each chat; between replies it keeps the connection of the agent's program, but runs no tools), putting it all together (`backend.js`), one server for two programs on a computer (`host.js`), and to start it `index.js` and `phone.js`
- `vault/`: the vault with private tokens: permissions and the log (`vault.js`), a request with a token (`request.js`), the connected apps (`apps.js`) and the calls to Composio (`composio.js`), encrypted files (`storage.js`) and the service in a container (`index.js`); `server/vault.js` connects to it or, on a computer, runs it in the app
- `docker/`: the server's containers: the installer, the agents' computer (`computer/`, where `screens.js` is the live view) and the gateway that isolates it (`gateway.js`)
- `electron/`: the window (`main.js`), the server inside the app and the `app://` protocol (`local.js`), the system vault (`vault.js`), the list of servers (`servers.js`), the screen shown while a server loads (`connecting.js`, `loading.js`), the SSH tunnel (`remote.js`)
- `src/i18n/`: interface texts and their translations
- `src/lib/`: the API client, the server's mirror on the device (`mirror.ts`), chats, threads and their order (`threads.ts`, `useReorder.ts`), their look (`marks.ts`), search in chats (`search.ts`), how actions look (`activity.ts`, `deeds.ts`), the copy in IndexedDB, attachments, dictation, reading aloud (`speech.ts`), PWA updates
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

The user picks a style, a color and a shape separately, and all styles share the same shapes, expressions and motion. Styles are listed in `src/skin/bloub/values.ts`; a new one needs a layer in `src/skin/bloub/index.tsx` and its drawing in `mobile/src/Face.tsx`. Fur outside the animated companion is two images per shape from `src/skin/bloub/plush/`: `body` takes the color, `shade` lies on top.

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
- **API key, model, language**: only if the service needs them. The language is a code such as `pl`; without it the service decides. The models to pick from come from the service's own `GET /models` next to `/audio/transcriptions`; those it marks with another `task` are left out, and a list in `languages` narrows the languages to pick from. When it gives no list or an error, you enter the name by hand.
- **Live text**: when the service marks the chosen model with `"streaming": true` in `GET /models`, the words appear in the message field while you speak. The device sends the sound in pieces of about 0.4 s, and Meldbot passes each on as `POST /audio/transcriptions/live?id=…&seq=0,1,2…&model=…&language=…` with raw PCM (16 kHz, 16-bit, mono) in the body; the answer is JSON with the whole `text` so far, and `end=1` closes the session. This is only a preview: after the recording ends, the whole of it is transcribed as usual and replaces the preview. Without live support, or when it breaks, nothing else changes.

These settings belong to the server, so they apply to every device connected to it, also a new one. To have them filled in from the start, put them in the server's `.env` (for a server in containers, the one in the install folder) as `MELDBOT_DICTATION_URL`, `MELDBOT_DICTATION_MODEL`, `MELDBOT_DICTATION_LANGUAGE` and `MELDBOT_DICTATION_KEY`; only the address is needed. What is saved in the app comes first, and removing the service there turns dictation off despite `.env`.

The device records up to 5 minutes as WAV (16 kHz, mono), and the Meldbot server sends it as `multipart/form-data` with `file`, `model` and `language`, and the key as `Authorization: Bearer`. The answer is JSON with `text`. Meldbot does not keep the recording; what the service does with it is up to the service. The key is kept like the keys of models and never comes back to a device. For a server in containers, `localhost` is the container itself, so use an address it can reach, and let its network in if the service filters by address.

Browsers and the desktop app give access to the microphone only over HTTPS or on the same computer, so for dictation open the `https://` address of the server, which the installer turns on in a Tailscale network. The phone app does not need it. Without a service, dictation works only in browsers that recognize speech themselves; the browser's vendor (e.g. Google or Apple) then hears it.

### Reading aloud

The speaker under a reply reads it aloud, and pressing it again stops. In the phone app it is in the menu of a held reply. Only one message plays at a time. Markdown marks, code blocks, addresses and emoji are left out. Who reads depends on the "Reading aloud" page of the server settings:

- **Nothing set**: if the dictation service is in a private network and its address ends with `/audio/transcriptions`, Meldbot also tries `/audio/speech` next to it. When nothing speaks there, or dictation is elsewhere, each device reads with its own voice.
- **Your own choice**: any service with OpenAI's `POST /audio/speech`. An empty address means the one next to dictation, with the same key unless you enter another. The model and the voice are sent only when filled in. Errors of a service you chose are shown instead of switching voices.
- **The voice of the device**: turns the service off for all devices.

The page lists the voices from `GET /audio/voices` and the speech models from `GET /models` next to the address of the service. When the list does not load, it says why and lets you try again or type the name. "Listen to a sample" reads a short text with the chosen voice before you save it.

The server sends JSON with `input`, `response_format: "mp3"`, `model` and `voice`, in pieces of up to 400 characters, and expects sound back. It does not keep the sound. The device's own voice follows the language of the interface; some browsers, e.g. on Linux, have none.

Shortcuts: Ctrl/Cmd+K new chat, Ctrl/Cmd+B agents panel, Ctrl/Cmd+Shift+S change server, Shift+Enter new line.
