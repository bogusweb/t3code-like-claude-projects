import { createModelSelection, pickModelSelection } from "@t3tools/shared/model";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useEnvironmentProviders, useEnvironments } from "../../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { ProjectCoordinatorControls } from "../ProjectCoordinatorControls";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { TraitsPicker } from "../chat/TraitsPicker";
import { toastManager } from "../ui/toast";
import { resolveDefaultModelSettingsPresentation } from "./ProjectDefaultsSettings.logic";
import { useSearchableSetting } from "./settingsSearch";
import { useSettingsScope } from "./SettingsScopeContext";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingResetButton,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useScopedModelDisabledReason } from "./useScopedModelAvailability";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

export function ProjectCoordinatorSettings() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const { target } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["coordinatorModelSelection"]);
  const { environments } = useEnvironments();
  const providersByEnvironment = useEnvironmentProviders();
  const representative = target
    ? environments.find((environment) => environment.environmentId === target.environmentId)
    : undefined;
  const providers =
    (representative?.serverConfig
      ? providersByEnvironment.get(representative.environmentId)
      : undefined) ?? EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, target?.projectId ?? null);
  const defaultPresentation = resolveDefaultModelSettingsPresentation(
    { entries, providers, settings, projectId: target?.projectId ?? null },
    m,
  );
  const configured = settings.coordinatorModelSelection;
  const selection = configured ?? defaultPresentation.selection;
  const modelOptions = getCustomModelOptionsByInstance(
    settings,
    providers,
    selection?.instanceId,
    selection?.model,
  );
  const activeEntry = entries.find((entry) => entry.instanceId === selection?.instanceId);
  const modelDisabledReason = useScopedModelDisabledReason(settings, entries);

  const setSelection = (value: typeof configured) => {
    const reason = value ? modelDisabledReason(value.instanceId, value.model) : null;
    if (reason) {
      toastManager.add({
        type: "error",
        title: gt`Coordinator model not saved`,
        description: reason,
      });
      return;
    }
    updateSettings({ coordinatorModelSelection: value });
  };

  return (
    <SettingsSection id="project-coordinator" title={gt`Coordinator`}>
      <SettingsRow
        {...searchableSetting("coordinator-enable")}
        description={gt`Starts a pinned thread that plans work and runs this project's other threads. Disabling unpins it and keeps its history.`}
        control={
          <ProjectCoordinatorControls
            projectRef={
              target?.projectId ? scopeProjectRef(target.environmentId, target.projectId) : null
            }
          />
        }
      />
      <SettingsRow
        serverScoped
        settingKeys={["coordinatorModelSelection"]}
        mixed={mixed}
        {...searchableSetting("coordinator-model")}
        description={gt`Model for this project's coordinator thread, which plans work and runs other threads. Automatic uses Claude Opus when Claude is set up, otherwise the project's default model.`}
        resetAction={
          mixed || configured !== null ? (
            <SettingResetButton
              ariaLabel={gt`Reset coordinator model to default`}
              onClick={() => updateSettings({ coordinatorModelSelection: null })}
            />
          ) : null
        }
        control={
          selection ? (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
              <ProviderModelPicker
                environmentId={representative?.environmentId ?? null}
                activeInstanceId={selection.instanceId}
                model={selection.model}
                lockedProvider={null}
                instanceEntries={entries}
                modelOptionsByInstance={modelOptions}
                triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                triggerAriaLabel={gt`Coordinator model`}
                {...(mixed
                  ? { triggerLabel: gt({ context: "values differ across targets" })`Mixed` }
                  : configured === null
                    ? { triggerLabel: gt({ context: "model chosen automatically" })`Automatic` }
                    : {})}
                getModelDisabledReason={modelDisabledReason}
                onOpenProviderSetup={(instanceId) => {
                  if (representative)
                    void navigate({
                      to: "/settings/providers",
                      search: { environmentId: representative.environmentId, instanceId },
                    });
                }}
                onInstanceModelChange={(instanceId, model) =>
                  setSelection(pickModelSelection(mixed ? null : configured, instanceId, model))
                }
              />
              {configured !== null && activeEntry && !mixed ? (
                <TraitsPicker
                  provider={activeEntry.driverKind}
                  models={activeEntry.models}
                  model={configured.model}
                  modelOptions={configured.options ?? []}
                  allowPromptInjectedEffort={false}
                  triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                  onModelOptionsChange={(options) =>
                    setSelection(
                      createModelSelection(configured.instanceId, configured.model, options),
                    )
                  }
                />
              ) : null}
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">
              {mixed
                ? gt({ context: "values differ across targets" })`Mixed`
                : gt`No providers available`}
            </span>
          )
        }
      />
    </SettingsSection>
  );
}
