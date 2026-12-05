// Standalone replacement for the artifact's Hatch SDK `SafeAreaTopScrim`
// (`@hatch/space-sdk/client`). In the artifact it renders a scrim over the
// device's top safe-area inset in the given background colour. The
// standalone equivalent is a plain element sized to the same inset via
// `env(safe-area-inset-top)`. Only the `backgroundColor` prop is used, at
// one call site in App.tsx, exactly as in the artifact.
export function SafeAreaTopScrim({
  backgroundColor,
}: {
  backgroundColor?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor,
      }}
    />
  );
}
