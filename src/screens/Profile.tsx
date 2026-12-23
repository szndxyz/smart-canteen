import { HoldToConfirmButton } from "../components/HoldToConfirmButton";

type Props = {
  name: string;
  onBack: () => void;
  onLogout: () => void;
};

// Figma "User profile" — frame 1:558.
// Log out is the supplied HoldToConfirmButton: hold 1.6 s to confirm.
export default function Profile({ name, onBack, onLogout }: Props) {
  return (
    <section className="screen gradient-screen profile-screen">
      <button type="button" className="bare-icon profile-back" onClick={onBack} aria-label="Back">
        <img src="/figma/profile-arrow.svg" alt="" />
      </button>

      <div className="gears" aria-hidden="true">
        <img src="/figma/gear-b.svg" alt="" />
        <img src="/figma/gear-a.svg" alt="" />
      </div>

      <div className="profile-sheet" />

      <div className="avatar">
        <img src="/figma/avatar.png" alt={name} />
      </div>
      <h1 className="profile-name">{name}</h1>

      <HoldToConfirmButton
        className="logout-btn"
        onConfirm={() => onLogout()}
      >
        <span>Log out</span>
        <img src="/figma/signout.svg" alt="" />
      </HoldToConfirmButton>
    </section>
  );
}
