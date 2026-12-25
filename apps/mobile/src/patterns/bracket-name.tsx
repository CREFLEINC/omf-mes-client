import './bracket-name.css';

export const bracketPartsOf = (itemName: string): string[] =>
  itemName.split(/(【[^】]*】)/u).filter((part) => part !== '');

export const BracketName = ({ text }: { text: string }) => (
  <>
    {bracketPartsOf(text).map((part) =>
      part.startsWith('【') ? (
        <span key={part} className="bracket-name__part">
          {part}
        </span>
      ) : (
        part
      ),
    )}
  </>
);
