import { MappingPage, type Params } from "@/components/chart/MappingPage";
export default function Page({searchParams}:{searchParams:Params}) {
  return <MappingPage global={true} searchParams={searchParams}/>;
}
