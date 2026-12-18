// SPDX-License-Identifier: GPL-3.0-or-later
import {runTool,mainThreadTool} from './execute.js';
self.onmessage = async ({data}) => {
  try {
    if (mainThreadTool(data.id)) throw Error('XML requires the document context');
    self.postMessage({ok:true,value:await runTool(data.id,data.values)});
  } catch (error) {
    self.postMessage({ok:false,error:error.message,location:error.location??null});
  }
};
