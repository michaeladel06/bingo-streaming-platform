# Bingo Chat & Sharing System Documentation

This document provides a technical overview of the real-time chat and media sharing system implemented in the Bingo mobile application.

## 1. Database & Connection Architecture
The system is built on **Supabase**, utilizing its PostgreSQL database and Realtime engine.

### Connection Client (`supabaseClient.js`)
The connection is initialized using the `@supabase/supabase-js` library.
*   **Endpoint**: `https://ljmqbsmpfmzzhrilctgv.supabase.co`
*   **Auth**: Uses `supabase.auth` for user session management.
*   **Database**: Accesses public tables (`messages`, `profiles`, `friendships`) using the Anon/Publishable key.

---

## 2. Chat Logic Functionality (`ChatPage.jsx`)

### `setupChat()`
**Purpose**: The main initialization routine for a chat session.
*   **Auth Check**: Retrieves the current logged-in user. Redirects to `/auth` if no session exists.
*   **Profile Fetching**: Queries the `profiles` table to get the friend's name and avatar.
*   **History Loading**: Fetches existing messages where the (sender/receiver) pair matches the current user and friend.
*   **Realtime Subscription**: Opens a Supabase Channel. It listens for `INSERT` events on the `messages` table. When a new message is detected where `receiver_id` is the current user, it updates the local state.

### `sendMessage()`
**Purpose**: Handles the user's "Send" action.
*   **Validation**: Ensures the input isn't empty.
*   **Optimistic UI**: Creates a temporary message object with a random ID and `status: 'pending'`. This is added to the UI immediately so the user feels no lag.
*   **Database Insert**: Performs an asynchronous `INSERT` to the `messages` table.
*   **Error Handling**: If the database insert fails, it removes the optimistic message and alerts the user.

### Message Rendering Logic
Inside the component's `map` function, every message is checked for the sharing protocol:
*   **Condition**: `msg.content.toUpperCase().startsWith('BINGO_SHARE:')` or `msg.content.toUpperCase().startsWith('BINGGOO_SHARE:')` (for legacy support)
*   **Parsing**: If true, it extracts the JSON payload using `JSON.parse()`.
*   **UI Branching**:
    *   **Text Message**: Renders a standard chat bubble.
    *   **Share Card**: Renders a "Media Card" with a poster image and title. Clicking this card uses `navigate()` to go to the movie/series detail page.

---

## 3. Sharing System Logic (`Detail.jsx`)

Sharing is integrated directly into the media detail view to allow users to recommend content to friends.

### `InAppSendModal` Component
This is a popup that appears when the "Send" button is clicked.
*   **`fetchFriends()`**: Queries the `friendships` table for all records with `status: 'accepted'` involving the current user. It then maps these to retrieve the friend's profile details.
*   **`handleSend(friendId)`**: 
    1.  Constructs a `shareData` object containing `id`, `title`, `image`, and `type`.
    2.  Cleans the `id` (removes prefixes like 's' or 'm') to ensure cross-platform compatibility.
    3.  Wraps this object in the `BINGO_SHARE:` prefix (legacy support for `BINGGOO_SHARE:` remains).
    4.  Inserts it into the `messages` table as a new message addressed to the chosen friend.

---

## 4. Data Protocol & Schema

### Sharing Protocol Format
```json
BINGO_SHARE:{
  "id": "12345",
  "title": "Movie Title",
  "image": "https://...",
  "type": "movie"
}
```

### Database Tables Reference

#### `messages` Table
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | UUID / Int | Primary Key |
| `sender_id` | UUID | Foreign key to `profiles.id` |
| `receiver_id` | UUID | Foreign key to `profiles.id` |
| `content` | Text | The message body or Share JSON |
| `created_at` | Timestamptz | Auto-generated timestamp |

#### `friendships` Table
| Column | Type | Description |
| :--- | :--- | :--- |
| `user_id` | UUID | Initiator of the friendship |
| `friend_id` | UUID | Recipient of the friendship |
| `status` | Text | Must be `'accepted'` for chat visibility |

---

## 5. UI/UX Features
*   **Directional Bubbles**: Self-messages align right (`flex-end`), friend-messages align left (`flex-start`).
*   **Input Handling**: Supports both the "Send" button and the "Enter" key for messaging.
*   **Pending State**: While a message is being sent, it is visually marked so the user knows it's in transit.
