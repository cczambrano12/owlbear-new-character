// Runs for every user in the room, even when the popover is closed:
// shows a notification whenever another player creates a character.
import OBR from "@owlbear-rodeo/sdk";
import { CHANNEL, isEntry, summarize } from "./shared.js";

OBR.onReady(() => {
  OBR.broadcast.onMessage(CHANNEL, ({ data }) => {
    if (isEntry(data)) OBR.notification.show(summarize(data), "INFO");
  });
});
