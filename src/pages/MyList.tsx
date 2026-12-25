import { useDocumentTitle } from "../hooks/useDocumentTitle";
import MyListContent from "../components/MyListContent";

export default function MyList() {
  useDocumentTitle("My List");

  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-[108px] sm:px-6 sm:pt-[132px]">
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        My List
      </h1>
      <MyListContent />
    </div>
  );
}
