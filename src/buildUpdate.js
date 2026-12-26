let newBuildAnnounced = false;
const newBuildWatchers = new Set();

export const hasAnnouncedNewBuild = () => newBuildAnnounced;

export const announceNewBuild = () => {
  newBuildAnnounced = true;
  newBuildWatchers.forEach((fn) => fn());
};

export const subscribeNewBuild = (fn) => {
  newBuildWatchers.add(fn);
  return () => newBuildWatchers.delete(fn);
};
