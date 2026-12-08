import './style.css';

export const metadata = {title:'Agent Lab | Spark Mock', description:'ห้องทดลอง Agent ด้วยข้อมูลสมมติ'};
export const viewport = {width:'device-width', initialScale:1, viewportFit:'cover'};

export default function Layout({children}) {
  return <html lang="th"><body>{children}</body></html>;
}
