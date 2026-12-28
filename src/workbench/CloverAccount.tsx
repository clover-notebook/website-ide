import { CircleUserRound, ExternalLink, LogIn, LogOut } from "lucide-react";
import type { MouseEvent } from "react";
import { t } from "../i18n/translate";
import { IconButton } from "../ui/common";
import type { Action } from "./types";
import type { CloverAccount } from "./useCloverAccount";
import type { useNotice } from "./useNotice";
import "./cloverAccount.css";

const Initial = ({ name }: { name: string }) => (
  <span className="account-initial" aria-hidden="true">
    {[...name][0]?.toUpperCase()}
  </span>
);

export const CloverAccountButton = ({
  account: { person },
  open,
  openMenu,
}: {
  account: CloverAccount;
  open: boolean;
  openMenu: (e: MouseEvent) => void;
}) => (
  <IconButton
    label={t("Clover Notebook account")}
    textLabel={t("Account")}
    title={
      person
        ? t("Clover Notebook account: {name}", { name: person.name })
        : t("Clover Notebook account")
    }
    className="clover-account"
    aria-haspopup="menu"
    aria-expanded={open}
    onClick={openMenu}
  >
    {person ? <Initial name={person.name} /> : <CircleUserRound />}
  </IconButton>
);

/** What someone can do with the account. The command palette has them too. */
export function cloverAccountActions(
  { address, person, signIn, signOut }: CloverAccount,
  notify: ReturnType<typeof useNotice>["notify"],
): Action[] {
  const openPage = (path: string) => () =>
    window.open(address + path, "_blank", "noopener");
  if (!person)
    return [
      {
        label: t("Sign in to Clover Notebook"),
        icon: <LogIn />,
        do: () => {
          if (navigator.onLine) void signIn();
          else notify(t("Connect to the internet to sign in."), "hint");
        },
      },
      {
        label: t("What the account keeps"),
        icon: <ExternalLink />,
        do: openPage("/privacy"),
      },
    ];
  return [
    {
      label: t("Open Clover Notebook account"),
      icon: <ExternalLink />,
      do: openPage("/"),
    },
    {
      label: t("Sign out of Clover Notebook"),
      icon: <LogOut />,
      do: () => {
        void signOut();
        notify(
          t(
            "Signed out here. On a shared computer, also sign out on the account page.",
          ),
          "hint",
        );
      },
    },
  ];
}

/** The menu of the button, which first says what the account is for. */
export const cloverAccountMenu = (
  account: CloverAccount,
  actions: Action[],
): Action[] => [
  {
    label: t("Account"),
    do: () => {},
    content: account.person ? (
      <div className="account-about signed-in">
        <Initial name={account.person.name} />
        <span>
          <small>{t("Clover Notebook account")}</small>
          <b title={account.person.name}>{account.person.name}</b>
        </span>
      </div>
    ) : (
      <div className="account-about">
        <b>{t("One account for all of Clover Notebook")}</b>
        <p>
          {t(
            "It is optional. Everything here works without it, and it never stores your code.",
          )}
        </p>
      </div>
    ),
  },
  ...actions,
];
