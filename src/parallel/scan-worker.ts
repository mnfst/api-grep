import { parentPort, workerData } from "node:worker_threads";
import { errorText } from "../lang/files.js";
import type { ReplyMessage, TaskMessage, WorkerData } from "./messages.js";
import { WorkerState } from "./worker-tasks.js";

/** A scan's worker thread (`pool.ts`): runs the tasks it is posted one at a time and posts back what they found. */
const state = new WorkerState((workerData as WorkerData).opts);
const port = parentPort!;

port.on("message", ({ id, task }: TaskMessage) => {
  void (async () => {
    let reply: ReplyMessage;
    try {
      reply = { id, result: await state.run(task) };
    } catch (err) {
      reply = { id, error: errorText(err) };
    }
    port.postMessage(reply);
  })();
});
