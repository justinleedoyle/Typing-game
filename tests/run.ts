// Test entry point for `npm test`. Imports each logic harness in sequence;
// each file runs its suites at import time and calls process.exit(1) on the
// first failed assertion (so a failure halts here with a non-zero code). If we
// reach the end, everything passed.
//
// Dependency-free by design — no vitest/jest. This makes the repo's existing
// "throwaway `npx tsx` logic harness" convention (MECHANICS_ROADMAP.md) a
// permanent, runnable suite. Add a new harness by importing it below.

console.log("Running logic test suites…\n");

await import("./runaLines.test.ts");
await import("./interactions.test.ts");
await import("./winterSoundscape.test.ts");
await import("./forgeSoundscape.test.ts");
await import("./forgeAudioIntegration.test.ts");
await import("./skySoundscape.test.ts");
await import("./skyAudioIntegration.test.ts");
await import("./woodSoundscape.test.ts");
await import("./woodAudioIntegration.test.ts");
await import("./finaleAudioIntegration.test.ts");
await import("./sayResolution.test.ts");
await import("./narrationLayout.test.ts");
await import("./pureMath.test.ts");
await import("./relicEffects.test.ts");
await import("./relicCombat.test.ts");
await import("./oneShotInvocation.test.ts");
await import("./oneShotInvoker.test.ts");
await import("./devUnlock.test.ts");
await import("./purist.test.ts");
await import("./wordTarget.test.ts");
await import("./movingWordEnemy.test.ts");
await import("./winterWolfStaging.test.ts");
await import("./winterHornHandoff.test.ts");
await import("./winterTraversal.test.ts");
await import("./winterFoxEncounter.test.ts");
await import("./winterFoxStage.test.ts");
await import("./winterReturnRoute.test.ts");
await import("./winterRetry.test.ts");
await import("./wrenReactions.test.ts");
await import("./realmFooting.test.ts");
await import("./finaleFacets.test.ts");
await import("./saveState.test.ts");
await import("./desktopFileStorage.test.ts");
await import("./desktopPackaging.test.ts");
await import("./desktopFullscreen.test.ts");
await import("./desktopBackend.test.ts");
await import("./saveTransfer.test.ts");
await import("./saveTransferStorage.test.ts");
await import("./journeyFiles.test.ts");
await import("./journeyTransferUI.test.ts");
await import("./transferSmoke.test.ts");
await import("./fonts.test.ts");
await import("./keyboardQueue.test.ts");
await import("./checkpointResources.test.ts");
await import("./bellCheckpoint.test.ts");
await import("./forgeCheckpoint.test.ts");
await import("./forgeResponses.test.ts");
await import("./skyCheckpoint.test.ts");
await import("./skyResponses.test.ts");
await import("./woodCheckpoint.test.ts");
await import("./woodResponses.test.ts");
await import("./saveSync.test.ts");
await import("./cloudReturn.test.ts");
await import("./openingCommit.test.ts");
await import("./saveRecovery.test.ts");
await import("./assetLoadRecovery.test.ts");
await import("./typingInput.test.ts");
await import("./sceneLifecycle.test.ts");
await import("./pauseInput.test.ts");
await import("./sceneInterruption.test.ts");
await import("./mobileInput.test.ts");
await import("./winterFireflyHandoff.test.ts");
await import("./finaleWords.test.ts");
await import("./finaleCompanionStaging.test.ts");
await import("./finaleResponses.test.ts");
await import("./chapterFlow.test.ts");
await import("./quietLordReading.test.ts");
await import("./consoleBand.test.ts");
await import("./guidedPractice.test.ts");
await import("./laterMechanicTeaching.test.ts");
await import("./forgePeacefulGuards.test.ts");
await import("./forgeHammerHandoff.test.ts");
await import("./skyStoryStaging.test.ts");
await import("./skyTraversalPaintings.test.ts");
await import("./skyBookActions.test.ts");
await import("./skyBeaconIntegration.test.ts");
await import("./bellTokenHandoff.test.ts");
await import("./woodStoryStaging.test.ts");
await import("./woodPropActions.test.ts");
await import("./woodCombatPresentation.test.ts");
await import("./bellWardenTiming.test.ts");
await import("./bellResponses.test.ts");
await import("./beatClockPause.test.ts");
await import("./bellRhythmInput.test.ts");
await import("./bellRhythmCue.test.ts");
await import("./bellStoryFlow.test.ts");
await import("./bellLectern.test.ts");
await import("./completionDeadline.test.ts");
await import("./chamberNavigation.test.ts");
await import("./almanacTitleFit.test.ts");
await import("./almanacContents.test.ts");
await import("./hubSceneIntegration.test.ts");
await import("./hubArrival.test.ts");
await import("./hubNewJourney.test.ts");
await import("./resetSave.test.ts");
await import("./settingsRecovery.test.ts");
await import("./saveChoice.test.ts");
await import("./titleSaveSafety.test.ts");
await import("./titleRecovery.test.ts");
await import("./realmLore.test.ts");
await import("./realmChoices.test.ts");
await import("./revisitStory.test.ts");
await import("./branchStoryConsistency.test.ts");
await import("./forgeRevisitStory.test.ts");
await import("./forgeWoodAftermath.test.ts");
await import("./woodPromiseStory.test.ts");
await import("./navigationPolicy.test.ts");
await import("./homecoming.test.ts");
await import("./soundscapePlayer.test.ts");
await import("./audioOwnership.test.ts");
await import("./bellSoundscape.test.ts");
await import("./bellAudioIntegration.test.ts");

console.log("\nAll logic test suites passed.");
// Force a clean exit: saveState.test imports the real supabase client, whose
// token-refresh timer otherwise keeps Node's event loop alive and hangs the
// process after the suites have already passed. (Failures exit(1) earlier.)
process.exit(0);
