import React, { useState } from "react";

interface PasswordInputProps {
  id?: string;
  placeholder?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
  /** Full Tailwind className for the <input>. Must include right padding (pr-[48px]) to leave room for the eye icon. */
  inputClassName?: string;
  autoComplete?: string;
}

/**
 * A password input with a show/hide toggle eye icon on the right.
 * Uses the same `material-symbols-outlined` icon set already present in the project.
 */
const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  placeholder = "Type password",
  value,
  onChange,
  required = false,
  inputClassName = "h-[55px] rounded-md text-black dark:text-white border border-gray-200 dark:border-[#172036] bg-white dark:bg-[#0c1427] px-[17px] pr-[48px] block w-full outline-0 transition-all placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:border-primary-500",
  autoComplete,
}) => {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={showPassword ? "text" : "password"}
        className={inputClassName}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        autoComplete={autoComplete}
      />
      {/* Eye toggle — vertically centred inside the input */}
      <span
        className="absolute right-[12px] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer select-none material-symbols-outlined text-[20px]"
        onClick={() => setShowPassword((v) => !v)}
        title={showPassword ? "Hide password" : "Show password"}
        role="button"
        aria-label={showPassword ? "Hide password" : "Show password"}
      >
        {showPassword ? "visibility_off" : "visibility"}
      </span>
    </div>
  );
};

export default PasswordInput;
